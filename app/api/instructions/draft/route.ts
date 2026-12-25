import { NextResponse } from "next/server";
import {
  BEDSIDE_BUCKET,
  LANGUAGE_LABELS,
  SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants";
import { isDemoMode } from "@/lib/env";
import { draftInstructionSchema } from "@/lib/instructions";
import { runSafetyGate, tamperFirstNumber } from "@/lib/safety-gate";
import { synthesizeSpeechWav, translateTextChunked } from "@/lib/sarvam/client";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MODEL,
  computeTtsCacheKey,
  ttsCachePath,
} from "@/lib/sarvam/tts";
import {
  hasNativeTemplate,
  renderFullSchedule,
  supportedTemplateLanguages,
} from "@/lib/templates";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "doctor") {
    return NextResponse.json(
      { error: "Only doctors can build bedside instructions." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = draftInstructionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid instruction input." },
      { status: 400 },
    );
  }

  const { patientId, language, adviceEn, translationMode, demoTamper } = parsed.data;

  if (!hasNativeTemplate(language)) {
    const supported = supportedTemplateLanguages()
      .map((code) => `${LANGUAGE_LABELS[code]} (${code})`)
      .join(", ");
    return NextResponse.json(
      {
        error: `No fixed dose template is available for ${LANGUAGE_LABELS[language]} (${language}) yet. Supported instruction languages: ${supported}.`,
      },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();

  const { data: activeOrders, error: ordersError } = await supabase
    .from("medication_orders")
    .select("drug_name, dose, route, times, food, days")
    .eq("patient_id", patientId)
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: true });

  if (ordersError) {
    return NextResponse.json({ error: ordersError.message }, { status: 500 });
  }
  if (!activeOrders || activeOrders.length === 0) {
    return NextResponse.json(
      { error: "Add at least one active medication order before building instructions." },
      { status: 400 },
    );
  }

  // Deterministic dose lines come ONLY from confirmed DB fields + fixed templates.
  const scheduleEn = renderFullSchedule(activeOrders, "en-IN");
  const scheduleTarget = renderFullSchedule(activeOrders, language);
  const sourceEn = [scheduleEn, adviceEn].filter(Boolean).join("\n");

  let translatedAdvice = adviceEn;
  let translated = "";
  let backTranslation = "";
  const shouldTamper = demoTamper && isDemoMode();

  try {
    // Translate ONLY adviceEn with Mayura (never drug names, doses, times, or durations).
    if (adviceEn && language !== "en-IN") {
      translatedAdvice = await translateTextChunked({
        text: adviceEn,
        sourceLanguage: "en-IN",
        targetLanguage: language,
        mode: translationMode,
      });
    }

    translated = [scheduleTarget, translatedAdvice].filter(Boolean).join("\n");
    if (shouldTamper) {
      translated = tamperFirstNumber(translated);
    }

    // Back-translate full script to English for safety-gate comparison.
    // sarvam-translate:v1 preserves deterministic drug/dose/time tokens faithfully.
    backTranslation =
      language === "en-IN"
        ? translated
        : await translateTextChunked({
            text: translated,
            sourceLanguage: language,
            targetLanguage: "en-IN",
            model: "sarvam-translate:v1",
          });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Translation failed.";
    return NextResponse.json(
      { error: `Sarvam translation failed: ${message}. Draft not created.` },
      { status: 502 },
    );
  }

  const checks = runSafetyGate({
    sourceEn,
    backTranslation,
    drugNames: activeOrders.map((o) => o.drug_name),
  });

  const admin = createSupabaseAdminClient();

  // Blocked drafts can never be published, so do not spend Bulbul credits on them.
  let audioPath = "";
  let audioCacheHit = false;

  if (checks.ok) {
    // Cache Bulbul TTS WAV in private bucket by SHA-256 of (model, voice, language, pace, text).
    const audioHash = computeTtsCacheKey({
      model: TTS_MODEL,
      voice: TTS_DEFAULT_VOICE,
      language,
      pace: TTS_DEFAULT_PACE,
      text: translated,
    });
    audioPath = ttsCachePath(audioHash);

    const { data: existingList } = await admin.storage
      .from(BEDSIDE_BUCKET)
      .list("tts", { search: `${audioHash}.wav`, limit: 1 });

    if (existingList && existingList.some((item) => item.name === `${audioHash}.wav`)) {
      audioCacheHit = true;
    } else {
      try {
        const wavBuffer = await synthesizeSpeechWav({
          text: translated,
          languageCode: language,
          pace: TTS_DEFAULT_PACE,
        });
        const { error: uploadError } = await admin.storage
          .from(BEDSIDE_BUCKET)
          .upload(audioPath, wavBuffer, {
            contentType: "audio/wav",
            upsert: true,
          });
        if (uploadError) {
          return NextResponse.json(
            { error: `Could not store bedside audio: ${uploadError.message}` },
            { status: 500 },
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "TTS failed.";
        return NextResponse.json(
          { error: `Sarvam TTS failed: ${message}. Draft not created.` },
          { status: 502 },
        );
      }
    }
  }

  // Retry on unique(patient_id, language, version) races from concurrent drafts.
  const MAX_VERSION_RETRIES = 3;
  let inserted: { id: string; version: number; status: string } | null = null;
  let insertError: { message: string; code?: string } | null = null;

  for (let attempt = 0; attempt < MAX_VERSION_RETRIES; attempt += 1) {
    const { data: latestRow } = await admin
      .from("bedside_instructions")
      .select("version")
      .eq("patient_id", patientId)
      .eq("language", language)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextVersion = (latestRow?.version ?? 0) + 1;

    const result = await admin
      .from("bedside_instructions")
      .insert({
        patient_id: patientId,
        version: nextVersion,
        language,
        source_en: sourceEn,
        translated,
        back_translation: backTranslation,
        checks,
        audio_path: audioPath,
        status: "draft",
      })
      .select("id, version, status")
      .single();

    if (!result.error && result.data) {
      inserted = result.data;
      insertError = null;
      break;
    }

    insertError = result.error;
    if (result.error?.code !== "23505") {
      break;
    }
  }

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to save instruction draft." },
      { status: 500 },
    );
  }

  const { data: signed } = audioPath
    ? await admin.storage
        .from(BEDSIDE_BUCKET)
        .createSignedUrl(audioPath, SIGNED_URL_TTL_SECONDS)
    : { data: null };

  return NextResponse.json(
    {
      id: inserted.id,
      version: inserted.version,
      language,
      sourceEn,
      translated,
      backTranslation,
      audioUrl: signed?.signedUrl ?? null,
      checks,
      status: inserted.status,
      audioCacheHit,
      demoTampered: shouldTamper,
      translationMode,
    },
    { status: 201 },
  );
}
