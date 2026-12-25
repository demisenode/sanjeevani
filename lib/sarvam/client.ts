import "server-only";

import { createHash } from "node:crypto";
import { SarvamAIClient } from "sarvamai";
import type { SupportedLanguage } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import { chunkTextForMayura } from "@/lib/safety-gate";
import {
  ORDER_EXTRACT_JSON_SCHEMA,
  ORDER_EXTRACT_SYSTEM_PROMPT,
  type ExtractedOrder,
  type TranscribeMode,
  normalizeExtractedOrder,
} from "@/lib/sarvam/order-extract";

export const TTS_MODEL = "bulbul:v4-flash";
export const TTS_DEFAULT_PACE = 0.85;
export const TTS_DEFAULT_VOICE = "default";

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

export function isRetryableSarvamError(err: unknown): boolean {
  const code = getStatusCode(err);
  if (code === 429 || code === 503) return true;
  if (err instanceof Error && /\b(429|503)\b/.test(err.message)) return true;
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
      await sleep(delaysMs[attempt]);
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
  const response = await withSarvamRetry(() =>
    sarvam.speechToText.transcribe({
      file: input.file,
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

export function computeTtsCacheKey(input: {
  model: string;
  voice: string;
  language: string;
  pace: number;
  text: string;
}): string {
  const payload = JSON.stringify([
    input.model,
    input.voice,
    input.language,
    input.pace,
    input.text,
  ]);
  return createHash("sha256").update(payload).digest("hex");
}

export function ttsCachePath(hash: string): string {
  return `tts/${hash}.wav`;
}

export async function translateTextChunked(input: {
  text: string;
  sourceLanguage: SupportedLanguage;
  targetLanguage: SupportedLanguage;
  mode?: "formal" | "modern-colloquial";
}): Promise<string> {
  const trimmed = input.text.trim();
  if (!trimmed || input.sourceLanguage === input.targetLanguage) {
    return trimmed;
  }

  const sarvam = getClient();
  const chunks = chunkTextForMayura(trimmed);
  const mode = input.mode ?? "formal";
  const outputs: string[] = [];

  for (const chunk of chunks) {
    const response = await withSarvamRetry(() =>
      sarvam.text.translate({
        model: "mayura:v1",
        input: chunk,
        source_language_code: input.sourceLanguage,
        target_language_code: input.targetLanguage,
        mode,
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
  const sarvam = getClient();
  const pace = input.pace ?? TTS_DEFAULT_PACE;
  const response = await withSarvamRetry(() =>
    sarvam.textToSpeech.convert({
      model: TTS_MODEL,
      text: input.text.slice(0, 2400),
      language_code: input.languageCode,
      pace,
      output_audio_codec: "wav",
    }),
  );

  const audioBase64 = response.audios?.[0];
  if (!audioBase64) {
    throw new Error("Bulbul TTS returned no audio data.");
  }
  return Buffer.from(audioBase64, "base64");
}
