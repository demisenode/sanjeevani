import { NextResponse } from "next/server";
import {
  RATE_LIMIT_PER_HOUR,
  detectDangerWords,
  hashBedsideToken,
  isBedsideLinkActive,
  resolveTriageLine,
  splitApprovedLines,
} from "@/lib/bedside";
import {
  BEDSIDE_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/constants";
import {
  runTriageDecision,
  synthesizeSpeechWav,
  transcribeAudio,
} from "@/lib/sarvam/client";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MODEL,
  computeTtsCacheKey,
  ttsCachePath,
} from "@/lib/sarvam/tts";
import { MAX_AUDIO_BYTES, buildKeyterms, isAllowedAudioMime } from "@/lib/sarvam/order-extract";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function isSupportedLanguage(val: string | null | undefined): val is SupportedLanguage {
  return Boolean(val) && (SUPPORTED_LANGUAGES as readonly string[]).includes(val as string);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid bedside link." }, { status: 404 });
  }

  const tokenHash = hashBedsideToken(token);
  const admin = createSupabaseAdminClient();

  const { data: link, error: linkError } = await admin
    .from("bedside_links")
    .select("token_hash, patient_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (linkError || !link || !isBedsideLinkActive(link)) {
    return NextResponse.json(
      { error: "This bedside link has expired or been revoked." },
      { status: 403 },
    );
  }

  // Enforce 10 questions/hour per bedside link.
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentCount } = await admin
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("link_token_hash", tokenHash)
    .gte("created_at", oneHourAgo);

  if ((recentCount ?? 0) >= RATE_LIMIT_PER_HOUR) {
    return NextResponse.json(
      { error: "Question limit reached (10 per hour). Please ask the ward nurse directly." },
      { status: 429 },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  let originalText = "";
  let englishText = "";
  let language: SupportedLanguage = "hi-IN";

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

    const keyterms = buildKeyterms([]);
    try {
      // Transcribe twice: original language + English translation (per SPEC).
      const [origRes, enRes] = await Promise.all([
        transcribeAudio({ file: audio, mode: "transcribe", languageCode: language, keyterms }),
        transcribeAudio({ file: audio, mode: "translate", languageCode: language, keyterms }),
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
  } else {
    let body: { text?: unknown; language?: unknown };
    try {
      body = (await request.json()) as { text?: unknown; language?: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    if (typeof body.language === "string" && isSupportedLanguage(body.language)) {
      language = body.language;
    }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 1000) {
      return NextResponse.json({ error: "Enter a short question (1–1000 characters)." }, { status: 400 });
    }
    originalText = text;
    englishText = text;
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
        patient_id: link.patient_id,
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
    .eq("patient_id", link.patient_id)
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
            const hash = computeTtsCacheKey({
              model: TTS_MODEL,
              voice: TTS_DEFAULT_VOICE,
              language: approvedRow.language,
              pace: TTS_DEFAULT_PACE,
              text: storedLine,
            });
            const path = ttsCachePath(hash);
            const { data: existing } = await admin.storage
              .from(BEDSIDE_BUCKET)
              .list("tts", { search: `${hash}.wav`, limit: 1 });
            if (!existing || !existing.some((f) => f.name === `${hash}.wav`)) {
              const wav = await synthesizeSpeechWav({
                text: storedLine,
                languageCode: isSupportedLanguage(approvedRow.language)
                  ? approvedRow.language
                  : "en-IN",
                pace: TTS_DEFAULT_PACE,
              });
              await admin.storage
                .from(BEDSIDE_BUCKET)
                .upload(path, wav, { contentType: "audio/wav", upsert: true });
            }
            const { data: signed } = await admin.storage
              .from(BEDSIDE_BUCKET)
              .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
            audioUrl = signed?.signedUrl ?? null;
          } catch {
            audioUrl = null;
          }

          return NextResponse.json({
            kind: "answer",
            text: storedLine,
            audioUrl,
          });
        }
      }

      // Escalate with urgent flag if triage requested urgency.
      const urgent = Boolean(decision?.urgent);
      const { data: ticket } = await admin
        .from("questions")
        .insert({
          patient_id: link.patient_id,
          link_token_hash: tokenHash,
          language,
          original_text: originalText,
          english_text: englishText,
          urgent,
          status: "open",
        })
        .select("id")
        .single();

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
      patient_id: link.patient_id,
      link_token_hash: tokenHash,
      language,
      original_text: originalText,
      english_text: englishText,
      urgent: false,
      status: "open",
    })
    .select("id")
    .single();

  return NextResponse.json({
    kind: "escalated",
    urgent: false,
    message: "Sent to the ward nurse. Reply will appear here.",
    questionId: ticket?.id ?? null,
  });
}
