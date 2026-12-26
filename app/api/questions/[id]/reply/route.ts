import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole } from "@/lib/api";
import { replyQuestionSchema } from "@/lib/bedside";
import {
  isSupportedLanguage,
  type SupportedLanguage,
} from "@/lib/constants";
import { translateTextChunked } from "@/lib/sarvam/client";
import { getOrCreateTtsSignedUrl } from "@/lib/sarvam/tts-cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(
    ["nurse", "doctor"],
    "Only nurses or doctors can reply to family questions.",
  );
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "question ID");
  if (parsedId.error) return parsedId.error;
  const id = parsedId.id;

  const parsed = await parseJsonBody(request, replyQuestionSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: question, error: fetchError } = await supabase
    .from("questions")
    .select("id, admission_id, language, status")
    .eq("id", id)
    .single();

  if (fetchError || !question) {
    return NextResponse.json({ error: "Question not found." }, { status: 404 });
  }
  if (question.status === "answered") {
    return NextResponse.json(
      { error: "This question has already been answered." },
      { status: 409 },
    );
  }
  if (question.status === "closed") {
    return NextResponse.json(
      { error: "This question was closed and can no longer be answered." },
      { status: 409 },
    );
  }
  if (question.status !== "open") {
    return NextResponse.json({ error: "This question is not open." }, { status: 409 });
  }

  let targetLang: SupportedLanguage = "hi-IN";
  if (isSupportedLanguage(question.language)) {
    targetLang = question.language;
  } else {
    const { data: admission } = await supabase
      .from("admissions")
      .select("language")
      .eq("id", question.admission_id)
      .single();
    if (isSupportedLanguage(admission?.language)) {
      targetLang = admission.language;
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
    const tts = await getOrCreateTtsSignedUrl({
      text: replyTranslated,
      language: targetLang,
    });
    if (tts.signedUrl) {
      replyAudioPath = tts.storagePath;
      replyAudioUrl = tts.signedUrl;
    } else {
      audioWarning =
        "Reply saved as text only — the audio link could not be created. The family will read the reply.";
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Speech synthesis failed.";
    replyAudioPath = null;
    audioWarning = `Reply saved as text only — Sarvam text-to-speech failed: ${msg}. The family will read the reply.`;
  }

  const { data: rows, error: rpcError } = await supabase.rpc("reply_question", {
    p_question: id,
    p_reply_en: replyEn,
    p_reply_translated: replyTranslated,
    p_reply_back_translation: replyBackTranslation,
    p_reply_audio_path: replyAudioPath,
  });

  if (rpcError) {
    if (rpcError.code === "P0001" && rpcError.message === "question already answered") {
      return NextResponse.json(
        { error: "This question has already been answered." },
        { status: 409 },
      );
    }
    if (rpcError.code === "P0001" && rpcError.message === "question closed") {
      return NextResponse.json(
        { error: "This question was closed and can no longer be answered." },
        { status: 409 },
      );
    }
    if (rpcError.code === "P0001" && rpcError.message === "question not found") {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }
    console.error("[api/questions/reply] reply_question RPC failed:", rpcError);
    return NextResponse.json(
      { error: "Failed to save reply." },
      { status: 500 },
    );
  }

  const updated = Array.isArray(rows) ? rows[0] : rows;

  return NextResponse.json({
    ok: true,
    replyTranslated,
    replyBackTranslation,
    replyAudioUrl,
    audioWarning,
    repliedAt: updated?.replied_at ?? new Date().toISOString(),
  });
}
