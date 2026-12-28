import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody } from "@/lib/api";
import {
  RATE_LIMIT_PER_HOUR,
  detectDangerWords,
  familyAskLanguageSchema,
  resolveActiveBedsideLink,
  resolveTriageLine,
  splitApprovedLines,
} from "@/lib/bedside";
import {
  isSupportedLanguage,
  type SupportedLanguage,
} from "@/lib/constants";
import {
  runTriageDecision,
  transcribeAudio,
} from "@/lib/sarvam/client";
import { getOrCreateTtsSignedUrl } from "@/lib/sarvam/tts-cache";
import { MAX_AUDIO_BYTES, buildKeyterms, isAllowedAudioMime } from "@/lib/sarvam/order-extract";
import { bedsideRepliesCacheKey, cacheDel, checkRateLimit } from "@/lib/redis";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const askTextSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Enter a short question (1–1000 characters).")
    .max(1000, "Enter a short question (1–1000 characters)."),
  language: familyAskLanguageSchema,
});

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const admin = createSupabaseAdminClient();

  const linkResult = await resolveActiveBedsideLink(admin, token);
  if (!linkResult.ok) {
    return NextResponse.json(
      { error: linkResult.error },
      { status: linkResult.status },
    );
  }
  const { tokenHash, link } = linkResult;
  const admissionId = link.admission_id;

  const contentType = request.headers.get("content-type") ?? "";
  let originalText = "";
  let englishText = "";
  let language: SupportedLanguage = "hi-IN";
  let pendingAudio: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Invalid form data." }, { status: 400 });
    }

    const audio = formData.get("audio");
    const rawLang = formData.get("language");
    if (typeof rawLang === "string" && isSupportedLanguage(rawLang)) {
      language = rawLang;
    }

    if (!(audio instanceof File) || audio.size === 0) {
      return NextResponse.json({ error: "Audio recording is required." }, { status: 400 });
    }
    if (audio.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: "Recording too large. Keep questions under 30 seconds." },
        { status: 413 },
      );
    }
    if (!isAllowedAudioMime(audio.type, audio.name)) {
      return NextResponse.json(
        { error: "Unsupported audio format." },
        { status: 415 },
      );
    }
    pendingAudio = audio;
  } else {
    const parsed = await parseJsonBody(request, askTextSchema);
    if (parsed.error) return parsed.error;
    if (parsed.data.language) {
      language = parsed.data.language;
    }
    originalText = parsed.data.text;
    englishText = parsed.data.text;
    if (!originalText && !englishText) {
      return NextResponse.json({ error: "No speech or text detected." }, { status: 422 });
    }
  }

  // Fast Redis burst guard before calling Sarvam (DB hourly RPC limit still applies).
  const burst = await checkRateLimit(`sanjeevani:rl:ask:${tokenHash}`, 15, 60);
  if (!burst.allowed) {
    return NextResponse.json(
      { error: "Too many questions sent quickly. Please wait a minute and try again." },
      { status: 429 },
    );
  }

  // Atomically enforce 10 questions/hour per bedside link AFTER cheap input validation
  // so invalid JSON, empty submissions, or bad uploads do not burn the family quota.
  const { data: allowed, error: quotaError } = await admin.rpc(
    "consume_bedside_ask_quota",
    {
      p_token_hash: tokenHash,
      p_limit: RATE_LIMIT_PER_HOUR,
      p_window_seconds: 3600,
    },
  );
  if (quotaError) {
    console.error("[api/b/ask] quota RPC failed:", quotaError);
    return NextResponse.json(
      { error: "Unable to process question right now. Please ask the ward nurse directly." },
      { status: 500 },
    );
  }
  if (!allowed) {
    return NextResponse.json(
      { error: "Question limit reached (10 per hour). Please ask the ward nurse directly." },
      { status: 429 },
    );
  }

  if (pendingAudio) {
    const keyterms = buildKeyterms([]);
    try {
      // Transcribe twice: original language + English translation (per SPEC).
      const [origRes, enRes] = await Promise.all([
        transcribeAudio({ file: pendingAudio, mode: "transcribe", languageCode: language, keyterms }),
        transcribeAudio({ file: pendingAudio, mode: "translate", languageCode: language, keyterms }),
      ]);
      originalText = origRes.transcript || enRes.transcript;
      englishText = enRes.transcript || origRes.transcript;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Transcription failed.";
      return NextResponse.json(
        { error: `Could not understand recording: ${msg}. Please type your question or call the nurse.` },
        { status: 502 },
      );
    }
  }

  if (!originalText && !englishText) {
    return NextResponse.json({ error: "No speech or text detected." }, { status: 422 });
  }

  // 1. Code-level danger-word check runs FIRST — always immediate urgent escalation.
  const dangerWords = detectDangerWords(`${originalText} ${englishText}`);
  if (dangerWords.length > 0) {
    const { data: ticket } = await admin
      .from("questions")
      .insert({
        admission_id: admissionId,
        link_token_hash: tokenHash,
        language,
        original_text: originalText,
        english_text: englishText,
        urgent: true,
        status: "open",
      })
      .select("id")
      .single();

    return NextResponse.json({
      kind: "escalated",
      urgent: true,
      dangerWords,
      message: "Call the nurse now",
      questionId: ticket?.id ?? null,
    });
  }

  // 2. Fetch latest APPROVED (non-stale) instruction for this patient.
  const { data: approvedList } = await admin
    .from("bedside_instructions")
    .select("language, source_en, translated, checks, approved_by")
    .eq("admission_id", admissionId)
    .eq("status", "approved")
    .not("approved_by", "is", null)
    .order("approved_at", { ascending: false });

  const approvedRow =
    (approvedList ?? []).find((r) => r.language === language) ?? approvedList?.[0] ?? null;

  if (approvedRow) {
    const checksOk = (approvedRow.checks as { ok?: unknown } | null)?.ok === true;
    const targetLines = splitApprovedLines(approvedRow.translated);
    const sourceLines = splitApprovedLines(approvedRow.source_en);

    if (checksOk && sourceLines.length > 0 && targetLines.length > 0) {
      const decision = await runTriageDecision(sourceLines, englishText).catch(() => null);
      if (decision && !decision.urgent) {
        const storedLine =
          resolveTriageLine(targetLines, decision) ?? resolveTriageLine(sourceLines, decision);
        if (storedLine) {
          let audioUrl: string | null = null;
          try {
            const tts = await getOrCreateTtsSignedUrl({
              text: storedLine,
              language: isSupportedLanguage(approvedRow.language)
                ? approvedRow.language
                : "en-IN",
              supabase: admin,
            });
            audioUrl = tts.signedUrl;
          } catch {
            audioUrl = null;
          }

          return NextResponse.json({
            kind: "answer",
            text: storedLine,
            language: approvedRow.language,
            audioUrl,
          });
        }
      }

      // Escalate with urgent flag if triage requested urgency.
      const urgent = Boolean(decision?.urgent);
      const { data: ticket } = await admin
        .from("questions")
        .insert({
          admission_id: admissionId,
          link_token_hash: tokenHash,
          language,
          original_text: originalText,
          english_text: englishText,
          urgent,
          status: "open",
        })
        .select("id")
        .single();

      await cacheDel(bedsideRepliesCacheKey(tokenHash));
      return NextResponse.json({
        kind: "escalated",
        urgent,
        message: urgent ? "Call the nurse now" : "Sent to the ward nurse. Reply will appear here.",
        questionId: ticket?.id ?? null,
      });
    }
  }

  // No approved guide or checks failed — escalate to nurse.
  const { data: ticket } = await admin
    .from("questions")
    .insert({
      admission_id: admissionId,
      link_token_hash: tokenHash,
      language,
      original_text: originalText,
      english_text: englishText,
      urgent: false,
      status: "open",
    })
    .select("id")
    .single();

  await cacheDel(bedsideRepliesCacheKey(tokenHash));
  return NextResponse.json({
    kind: "escalated",
    urgent: false,
    message: "Sent to the ward nurse. Reply will appear here.",
    questionId: ticket?.id ?? null,
  });
}
