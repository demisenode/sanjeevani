import { NextResponse } from "next/server";
import { replyQuestionSchema } from "@/lib/bedside";
import {
  BEDSIDE_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/constants";
import { synthesizeSpeechWav, translateTextChunked } from "@/lib/sarvam/client";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MODEL,
  computeTtsCacheKey,
  ttsCachePath,
} from "@/lib/sarvam/tts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStaffSession } from "@/lib/supabase/server";

function isSupportedLanguage(val: string | null | undefined): val is SupportedLanguage {
  return Boolean(val) && (SUPPORTED_LANGUAGES as readonly string[]).includes(val as string);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "nurse" && session.role !== "doctor") {
    return NextResponse.json(
      { error: "Only nurses or doctors can reply to family questions." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = replyQuestionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reply text." },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: question, error: fetchError } = await admin
    .from("questions")
    .select("id, patient_id, language")
    .eq("id", id)
    .single();

  if (fetchError || !question) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }

  let targetLang: SupportedLanguage = "hi-IN";
  if (isSupportedLanguage(question.language)) {
    targetLang = question.language;
  } else {
    const { data: patient } = await admin
      .from("patients")
      .select("language")
      .eq("id", question.patient_id)
      .single();
    if (isSupportedLanguage(patient?.language)) {
      targetLang = patient.language;
    }
  }

  const { replyEn, preview } = parsed.data;
  let replyTranslated = replyEn;
  let replyBackTranslation = replyEn;

  try {
    if (targetLang !== "en-IN") {
      replyTranslated = await translateTextChunked({
        text: replyEn,
        sourceLanguage: "en-IN",
        targetLanguage: targetLang,
        mode: "formal",
      });
      replyBackTranslation = await translateTextChunked({
        text: replyTranslated,
        sourceLanguage: targetLang,
        targetLanguage: "en-IN",
        mode: "formal",
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Translation failed.";
    return NextResponse.json(
      { error: `Sarvam translation failed: ${msg}. Reply not sent.` },
      { status: 502 },
    );
  }

  // Preview mode: let the nurse verify the back-translation before anything reaches the family.
  if (preview) {
    return NextResponse.json({
      ok: true,
      preview: true,
      language: targetLang,
      replyTranslated,
      replyBackTranslation,
    });
  }

  let replyAudioPath: string | null = null;
  let replyAudioUrl: string | null = null;
  let audioWarning: string | null = null;
  try {
    const hash = computeTtsCacheKey({
      model: TTS_MODEL,
      voice: TTS_DEFAULT_VOICE,
      language: targetLang,
      pace: TTS_DEFAULT_PACE,
      text: replyTranslated,
    });
    const path = ttsCachePath(hash);
    const { data: existing } = await admin.storage
      .from(BEDSIDE_BUCKET)
      .list("tts", { search: `${hash}.wav`, limit: 1 });
    if (!existing || !existing.some((f) => f.name === `${hash}.wav`)) {
      const wav = await synthesizeSpeechWav({
        text: replyTranslated,
        languageCode: targetLang,
        pace: TTS_DEFAULT_PACE,
      });
      await admin.storage
        .from(BEDSIDE_BUCKET)
        .upload(path, wav, { contentType: "audio/wav", upsert: true });
    }
    const { data: signed } = await admin.storage
      .from(BEDSIDE_BUCKET)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    replyAudioPath = path;
    replyAudioUrl = signed?.signedUrl ?? null;
    if (!replyAudioUrl) {
      replyAudioPath = null;
      audioWarning =
        "Reply saved as text only — the audio link could not be created. The family will read the reply.";
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Speech synthesis failed.";
    replyAudioPath = null;
    audioWarning = `Reply saved as text only — Sarvam text-to-speech failed: ${msg}. The family will read the reply.`;
  }

  const repliedAt = new Date().toISOString();
  const { error: updateError } = await admin
    .from("questions")
    .update({
      status: "answered",
      reply_en: replyEn,
      reply_translated: replyTranslated,
      reply_back_translation: replyBackTranslation,
      reply_audio_path: replyAudioPath,
      replied_by: session.userId,
      replied_at: repliedAt,
    })
    .eq("id", id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    replyTranslated,
    replyBackTranslation,
    replyAudioUrl,
    audioWarning,
    repliedAt,
  });
}
