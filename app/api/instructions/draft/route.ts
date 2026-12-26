import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { LANGUAGE_LABELS } from "@/lib/constants";
import { isDemoMode } from "@/lib/env";
import { draftInstructionSchema } from "@/lib/instructions";
import { runSafetyGate, tamperFirstNumber } from "@/lib/safety-gate";
import { translateTextChunked } from "@/lib/sarvam/client";
import { getOrCreateTtsSignedUrl } from "@/lib/sarvam/tts-cache";
import {
  hasNativeTemplate,
  renderFullSchedule,
  supportedTemplateLanguages,
} from "@/lib/templates";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can build bedside instructions.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, draftInstructionSchema);
  if (parsed.error) return parsed.error;

  const { admissionId, language, adviceEn, translationMode, demoTamper } = parsed.data;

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

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status, clinically_cleared_at, discharge_ready_at")
    .eq("id", admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Instructions can only be drafted for admitted patients." },
      { status: 409 },
    );
  }
  if (!admission.clinically_cleared_at) {
    return NextResponse.json(
      { error: "Clinical clearance is required before drafting instructions." },
      { status: 409 },
    );
  }
  if (admission.discharge_ready_at) {
    return NextResponse.json(
      { error: "Admission is ready for discharge. Withdraw discharge readiness first." },
      { status: 409 },
    );
  }

  const { data: activeOrders, error: ordersError } = await supabase
    .from("medication_orders")
    .select("id, drug_name, dose, route, times, food, days, created_at")
    .eq("admission_id", admissionId)
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (ordersError) {
    console.error("[api/instructions/draft] failed to load orders:", ordersError);
    return NextResponse.json(
      { error: "Failed to load active medication orders." },
      { status: 500 },
    );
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

  // Blocked drafts can never be published, so do not spend Bulbul credits on them.
  let audioPath = "";
  let audioUrl: string | null = null;
  let audioCacheHit = false;

  if (checks.ok) {
    try {
      const tts = await getOrCreateTtsSignedUrl({
        text: translated,
        language,
      });
      audioPath = tts.storagePath;
      audioUrl = tts.signedUrl;
      audioCacheHit = tts.cached;
    } catch (err) {
      const message = err instanceof Error ? err.message : "TTS failed.";
      return NextResponse.json(
        { error: `Sarvam TTS failed: ${message}. Draft not created.` },
        { status: 502 },
      );
    }
  }

  const { data: rows, error: rpcError } = await supabase.rpc(
    "save_instruction_draft",
    {
      p_admission: admissionId,
      p_language: language,
      p_source_en: sourceEn,
      p_translated: translated,
      p_back_translation: backTranslation,
      p_checks: checks,
      p_audio_path: audioPath,
    },
  );

  const inserted = Array.isArray(rows) ? rows[0] : rows;

  if (rpcError || !inserted) {
    console.error("[api/instructions/draft] save_instruction_draft RPC failed:", rpcError);
    return NextResponse.json(
      { error: "Failed to save instruction draft." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      id: inserted.id,
      version: inserted.version,
      language,
      sourceEn,
      translated,
      backTranslation,
      audioUrl,
      checks,
      status: inserted.status,
      audioCacheHit,
      demoTampered: shouldTamper,
      translationMode,
    },
    { status: 201 },
  );
}
