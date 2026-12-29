import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { SarvamAIClient } from "sarvamai";
import type { SupportedLanguage } from "@/lib/constants";
import { getServerEnv } from "@/lib/env";
import {
  TRIAGE_JSON_SCHEMA,
  TRIAGE_SYSTEM_PROMPT,
  triageDecisionSchema,
  type TriageDecision,
} from "@/lib/bedside";
import {
  ADMISSION_DICTATE_OUTPUT_RULES,
  DOC_CLASSIFY_CATEGORIES,
  DOC_EXTRACT_SCHEMA,
  QUERY_TRIAGE_CRITERIA,
  QUERY_URGENCY_LEVELS,
  isDocAiTerminalStatus,
  parseAdmissionDictateOutput,
  parseDocClassifyResult,
  parseDocExtractResult,
  parseQueryTriageResponse,
  toDictateLanguageCode,
  type AdmissionDictateDraft,
  type DictateTarget,
  type DocAiJobKind,
  type DocClassifySuggestion,
  type DocExtractedField,
  type QueryTriageSuggestion,
} from "@/lib/reception-ai";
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
import { withAiTelemetry } from "@/lib/sarvam/telemetry";

function getClient(): SarvamAIClient {
  const { SARVAM_API_KEY } = getServerEnv();
  // Disable SDK internal retries so withSarvamRetry owns the single retry loop.
  return new SarvamAIClient({
    apiSubscriptionKey: SARVAM_API_KEY,
    maxRetries: 0,
    timeoutInSeconds: 25,
  });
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
  const response = await withAiTelemetry("saaras:v4", "transcribe", () =>
    withSarvamRetry(() =>
      sarvam.speechToText.transcribe({
        file,
        model: "saaras:v4",
        mode: input.mode,
        ...(input.languageCode ? { language_code: input.languageCode } : {}),
        keyterms: input.keyterms,
      }),
    ),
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

  const response = await withAiTelemetry("sarvam-105b", "order_extract", () =>
    withSarvamRetry(() =>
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
    ),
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

  const feature = model === "sarvam-translate:v1" ? "back_translate" : "translate";
  for (const chunk of chunks) {
    const response = await withAiTelemetry(model, feature, () =>
      withSarvamRetry(() =>
        sarvam.text.translate({
          model,
          input: chunk,
          source_language_code: input.sourceLanguage,
          target_language_code: input.targetLanguage,
          ...(model === "mayura:v1" ? { mode } : {}),
          numerals_format: "international",
        }),
      ),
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
    const response = await withAiTelemetry(TTS_MODEL, "tts", () =>
      withSarvamRetry(() =>
        sarvam.textToSpeech.convert({
          model: TTS_MODEL,
          text: chunk,
          language_code: input.languageCode,
          speaker: TTS_DEFAULT_VOICE,
          pace,
          output_audio_codec: "wav",
        }),
      ),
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
  feature?: string;
}): Promise<T> {
  const sarvam = getClient();
  const response = await withAiTelemetry(
    "sarvam-105b-conversations",
    input.feature ?? "note_feedback",
    () =>
      withSarvamRetry(() =>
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
      ),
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

  const response = await withAiTelemetry("sarvam-105b-conversations", "family_triage", () =>
    withSarvamRetry(() =>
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
    ),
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

export async function triageReceptionQuery(
  note: string,
): Promise<QueryTriageSuggestion | null> {
  const sarvam = getClient();
  const response = await withAiTelemetry("sarvam-prism", "query_triage", () =>
    withSarvamRetry(() =>
      sarvam.decisions.create({
        model: "sarvam-prism",
        state: note,
        questions: {
          category: {
            type: "choice",
            instructions: "Which hospital reception desk ticket category best matches this note?",
            criteria: QUERY_TRIAGE_CRITERIA,
          },
          refer_clinical: {
            type: "noul",
            instructions:
              "Should this reception note be referred to a doctor or nurse because it involves symptoms, medication, pain, test interpretation, or clinical care?",
            criteria: {
              true: "Mentions medical symptoms, medication/dose questions, clinical urgency, or care decisions needing staff review.",
              false: "Purely administrative, billing, timing, ID/consent document, or logistics question.",
            },
          },
          urgency: {
            type: "score",
            instructions: "How urgent is follow-up by reception staff for this ticket?",
            criteria: [...QUERY_URGENCY_LEVELS],
          },
        },
      }),
    ),
  );

  return parseQueryTriageResponse(response);
}

const DOC_AI_TOKEN_TTL_MS = 10 * 60 * 1000;

export interface DocAiJobTokenPayload {
  jobId: string;
  kind: DocAiJobKind;
  versionId: string;
  userId: string;
  exp: number;
}

function hmacSign(data: string): Buffer {
  const { SUPABASE_SECRET_KEY } = getServerEnv();
  return createHmac("sha256", SUPABASE_SECRET_KEY).update(data).digest();
}

export function signDocAiJobToken(
  input: Omit<DocAiJobTokenPayload, "exp">,
): string {
  const payload: DocAiJobTokenPayload = {
    ...input,
    exp: Date.now() + DOC_AI_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(encoded).toString("base64url");
  return `${encoded}.${sig}`;
}

export function verifyDocAiJobToken(
  token: string,
  expected: { jobId: string; kind: DocAiJobKind; userId: string },
): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = hmacSign(encoded);
  const actualSig = Buffer.from(sig, "base64url");
  if (expectedSig.length !== actualSig.length) return false;
  if (!timingSafeEqual(expectedSig, actualSig)) return false;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object") return false;
  const rec = parsed as Partial<DocAiJobTokenPayload>;
  return (
    rec.jobId === expected.jobId &&
    rec.kind === expected.kind &&
    rec.userId === expected.userId &&
    typeof rec.exp === "number" &&
    rec.exp > Date.now()
  );
}

export async function startReceptionDocClassify(file: File): Promise<string> {
  const sarvam = getClient();
  const idempotencyKey = randomUUID();
  const response = await withAiTelemetry("docAi", "doc_classify", () =>
    withSarvamRetry(() =>
      sarvam.docAi.classify({
        "Idempotency-Key": idempotencyKey,
        file: [file],
        request: {
          config: {
            categories: DOC_CLASSIFY_CATEGORIES,
            unmatched_behavior: "other",
          },
        },
      }),
    ),
  );
  if (!response.job_id) {
    throw new Error("Sarvam DocAI classify did not return a job ID.");
  }
  return response.job_id;
}

export async function startReceptionDocExtract(file: File): Promise<string> {
  const sarvam = getClient();
  const idempotencyKey = randomUUID();
  const response = await withAiTelemetry("docAi", "doc_extract", () =>
    withSarvamRetry(() =>
      sarvam.docAi.extract({
        "Idempotency-Key": idempotencyKey,
        file: [file],
        schema: DOC_EXTRACT_SCHEMA,
        output_format: "json",
        mode: "basic",
        auto_orient: true,
      }),
    ),
  );
  if (!response.job_id) {
    throw new Error("Sarvam DocAI extract did not return a job ID.");
  }
  return response.job_id;
}

export interface DocAiPollResult {
  status: string;
  terminal: boolean;
  classification: DocClassifySuggestion | null;
  extractedFields: DocExtractedField[];
  errorMessage: string | null;
}

export async function pollReceptionDocAiJob(
  jobId: string,
  kind: DocAiJobKind,
): Promise<DocAiPollResult> {
  const sarvam = getClient();
  const statusRes = await withSarvamRetry(() => sarvam.docAi.getStatus(jobId));
  const status = statusRes.status ?? "pending";
  const terminal = isDocAiTerminalStatus(status);

  if (!terminal) {
    return {
      status,
      terminal: false,
      classification: null,
      extractedFields: [],
      errorMessage: null,
    };
  }

  const allDocsFailed =
    status === "partially_completed" &&
    Array.isArray(statusRes.documents) &&
    statusRes.documents.length > 0 &&
    statusRes.documents.every((d) => d.status === "failed" || d.status === "rejected");

  if (status === "failed" || status === "rejected" || allDocsFailed) {
    const upstreamError =
      statusRes.error?.message ??
      statusRes.documents?.find((d) => d.error?.message)?.error?.message ??
      null;
    if (upstreamError) {
      console.error("[sarvam/docAi] job failed:", { kind, status, upstreamError: upstreamError.slice(0, 200) });
    }
    return {
      status,
      terminal: true,
      classification: null,
      extractedFields: [],
      errorMessage: "Sarvam DocAI could not process this file.",
    };
  }

  const results = await withSarvamRetry(() => sarvam.docAi.getResults(jobId));
  if (kind === "classify") {
    return {
      status,
      terminal: true,
      classification: parseDocClassifyResult(results),
      extractedFields: [],
      errorMessage: null,
    };
  }

  return {
    status,
    terminal: true,
    classification: null,
    extractedFields: parseDocExtractResult(results),
    errorMessage: null,
  };
}

export interface DictateReceptionResult {
  transcript: string;
  text: string;
  languageCode: string | null;
  degraded: boolean;
  admissionDraft: AdmissionDictateDraft | null;
}

export async function dictateReceptionAudio(input: {
  file: File;
  target: DictateTarget;
  languageCode?: string | null;
}): Promise<DictateReceptionResult> {
  const sarvam = getClient();
  const rawType = input.file.type;
  const cleanType = baseMimeType(rawType);
  const file =
    cleanType && cleanType !== rawType
      ? new File([input.file], input.file.name, { type: cleanType })
      : input.file;

  const lang = toDictateLanguageCode(input.languageCode);
  const response = await withAiTelemetry("dictate", "reception_dictate", () =>
    withSarvamRetry(() =>
      sarvam.dictate.transcribe({
        file,
        language_code: lang as "auto",
        mode: "codemix",
        style: { preset: "clean" },
        ...(input.target === "admission"
          ? { output_rules: ADMISSION_DICTATE_OUTPUT_RULES }
          : {}),
      }),
    ),
  );

  return {
    transcript: (response.transcript ?? "").trim(),
    text: (response.text ?? "").trim(),
    languageCode: response.language_code ?? null,
    degraded: Boolean(response.degraded),
    admissionDraft:
      input.target === "admission"
        ? parseAdmissionDictateOutput(response.output)
        : null,
  };
}
