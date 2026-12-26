import "server-only";

import { SarvamAIClient } from "sarvamai";
import type { SupportedLanguage } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import {
  TRIAGE_JSON_SCHEMA,
  TRIAGE_SYSTEM_PROMPT,
  triageDecisionSchema,
  type TriageDecision,
} from "@/lib/bedside";
import { chunkTextForMayura } from "@/lib/safety-gate";
import {
  baseMimeType,
  ORDER_EXTRACT_JSON_SCHEMA,
  ORDER_EXTRACT_SYSTEM_PROMPT,
  type ExtractedOrder,
  type TranscribeMode,
  normalizeExtractedOrder,
} from "@/lib/sarvam/order-extract";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MAX_CHARS,
  TTS_MODEL,
  concatWavBuffers,
} from "@/lib/sarvam/tts";

function getClient(): SarvamAIClient {
  const { SARVAM_API_KEY } = getServerEnv();
  return new SarvamAIClient({ apiSubscriptionKey: SARVAM_API_KEY });
}

function getStatusCode(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  if (typeof record.statusCode === "number") return record.statusCode;
  if (typeof record.status === "number") return record.status;
  return null;
}

const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ENOTFOUND",
]);

function getErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;
  if (typeof record.code === "string") return record.code;
  const cause = record.cause;
  if (cause && typeof cause === "object") {
    const causeCode = (cause as Record<string, unknown>).code;
    if (typeof causeCode === "string") return causeCode;
  }
  return null;
}

export function isRetryableSarvamError(err: unknown): boolean {
  const code = getStatusCode(err);
  if (code !== null && RETRYABLE_STATUS_CODES.has(code)) return true;
  const netCode = getErrorCode(err);
  if (netCode !== null && RETRYABLE_NETWORK_CODES.has(netCode)) return true;
  if (err instanceof TypeError && /fetch failed|network/i.test(err.message)) return true;
  if (
    err instanceof Error &&
    (/\b(429|502|503|504)\b/.test(err.message) ||
      /fetch failed|econnreset|etimedout|econnrefused|enotfound|socket hang up/i.test(
        err.message,
      ))
  ) {
    return true;
  }
  return false;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withSarvamRetry<T>(
  fn: () => Promise<T>,
  delaysMs: readonly number[] = [500, 1200],
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (!isRetryableSarvamError(err) || attempt >= delaysMs.length) {
        throw err;
      }
      const baseDelay = delaysMs[attempt];
      const jitter = baseDelay > 0 ? Math.floor(Math.random() * Math.ceil(baseDelay * 0.25)) : 0;
      await sleep(baseDelay + jitter);
      attempt += 1;
    }
  }
}

export interface TranscribeAudioInput {
  file: File;
  mode: TranscribeMode;
  languageCode?: SupportedLanguage;
  keyterms: string[];
}

export interface TranscribeAudioResult {
  transcript: string;
  languageCode: string | null;
}

export async function transcribeAudio(
  input: TranscribeAudioInput,
): Promise<TranscribeAudioResult> {
  const sarvam = getClient();
  // Sarvam rejects MIME parameters like "audio/webm;codecs=opus"; send only the base type.
  const rawType = input.file.type;
  const cleanType = baseMimeType(rawType);
  const file =
    cleanType && cleanType !== rawType
      ? new File([input.file], input.file.name, { type: cleanType })
      : input.file;
  const response = await withSarvamRetry(() =>
    sarvam.speechToText.transcribe({
      file,
      model: "saaras:v4",
      mode: input.mode,
      ...(input.languageCode ? { language_code: input.languageCode } : {}),
      keyterms: input.keyterms,
    }),
  );

  return {
    transcript: (response.transcript ?? "").trim(),
    languageCode: response.language_code ?? null,
  };
}

export async function extractOrderDraft(
  transcript: string,
  patientDrugs: string[],
): Promise<ExtractedOrder | null> {
  const sarvam = getClient();
  const drugHint =
    patientDrugs.length > 0
      ? `\nExisting active drugs for this patient (use for spelling only, do not add unless spoken): ${patientDrugs.join(", ")}`
      : "";

  const response = await withSarvamRetry(() =>
    sarvam.chat.completionsV2({
      model: "sarvam-105b",
      messages: [
        { role: "system", content: ORDER_EXTRACT_SYSTEM_PROMPT },
        { role: "user", content: `Transcript: "${transcript}"${drugHint}` },
      ],
      reasoning_effort: null as unknown as undefined,
      temperature: 0.1,
      max_tokens: 512,
      response_format: {
        type: "json_schema",
        json_schema: ORDER_EXTRACT_JSON_SCHEMA,
      },
    }),
  );

  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(content);
  } catch {
    return null;
  }

  return normalizeExtractedOrder(parsedJson);
}

export async function translateTextChunked(input: {
  text: string;
  sourceLanguage: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  mode?: "formal" | "modern-colloquial";
  model?: "mayura:v1" | "sarvam-translate:v1";
}): Promise<string> {
  const trimmed = input.text.trim();
  if (!trimmed || input.sourceLanguage === input.targetLanguage) {
    return trimmed;
  }

  const sarvam = getClient();
  const chunks = chunkTextForMayura(trimmed);
  const model = input.model ?? "mayura:v1";
  const mode = input.mode ?? "formal";
  const outputs: string[] = [];

  for (const chunk of chunks) {
    const response = await withSarvamRetry(() =>
      sarvam.text.translate({
        model,
        input: chunk,
        source_language_code: input.sourceLanguage,
        target_language_code: input.targetLanguage,
        ...(model === "mayura:v1" ? { mode } : {}),
        numerals_format: "international",
      }),
    );
    outputs.push((response.translated_text ?? "").trim());
  }

  return outputs.filter(Boolean).join("\n");
}

export async function synthesizeSpeechWav(input: {
  text: string;
  languageCode: SupportedLanguage;
  pace?: number;
}): Promise<Buffer> {
  const trimmed = input.text.trim();
  if (!trimmed) {
    throw new Error("No text to synthesize.");
  }

  const sarvam = getClient();
  const pace = input.pace ?? TTS_DEFAULT_PACE;
  // Chunk instead of slicing: never silently drop part of a patient-facing script.
  const chunks = chunkTextForMayura(trimmed, TTS_MAX_CHARS);
  const buffers: Buffer[] = [];

  for (const chunk of chunks) {
    const response = await withSarvamRetry(() =>
      sarvam.textToSpeech.convert({
        model: TTS_MODEL,
        text: chunk,
        language_code: input.languageCode,
        speaker: TTS_DEFAULT_VOICE,
        pace,
        output_audio_codec: "wav",
      }),
    );

    const audioBase64 = response.audios?.[0];
    if (!audioBase64) {
      throw new Error("Bulbul TTS returned no audio data.");
    }
    buffers.push(Buffer.from(audioBase64, "base64"));
  }

  return concatWavBuffers(buffers);
}

export async function chatCompletionJson<T>(input: {
  systemPrompt: string;
  userPrompt: string;
  jsonSchema: {
    name: string;
    strict: boolean;
    schema: Record<string, unknown>;
  };
  maxTokens?: number;
}): Promise<T> {
  const sarvam = getClient();
  const response = await withSarvamRetry(() =>
    sarvam.chat.completionsV2({
      model: "sarvam-105b-conversations",
      messages: [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPrompt },
      ],
      max_tokens: input.maxTokens ?? 512,
      response_format: {
        type: "json_schema",
        json_schema: input.jsonSchema,
      },
    }),
  );

  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("Sarvam chat completion returned empty content.");
  }

  return JSON.parse(content) as T;
}

export async function runTriageDecision(
  approvedLines: string[],
  questionEn: string,
): Promise<TriageDecision | null> {
  const sarvam = getClient();
  const numbered = approvedLines.map((line, idx) => `${idx}: ${line}`).join("\n");

  const response = await withSarvamRetry(() =>
    sarvam.chat.completionsV2({
      model: "sarvam-105b-conversations",
      messages: [
        { role: "system", content: TRIAGE_SYSTEM_PROMPT },
        {
          role: "user",
          content: `Approved script:\n${numbered}\n\nFamily question (English): "${questionEn}"`,
        },
      ],
      max_tokens: 256,
      response_format: {
        type: "json_schema",
        json_schema: TRIAGE_JSON_SCHEMA,
      },
    }),
  );

  const content = response.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    return null;
  }

  try {
    return triageDecisionSchema.parse(JSON.parse(content));
  } catch {
    return null;
  }
}
