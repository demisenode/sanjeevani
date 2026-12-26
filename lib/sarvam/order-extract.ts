import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "../constants";
import { FOOD_OPTIONS, FREQUENCY_PRESETS, TIME_HHMM_REGEX } from "../orders";

export const DEFAULT_KEYTERMS = [
  "paracetamol",
  "amoxicillin",
  "SpO2",
  "BD",
  "TDS",
  "OD",
  "SOS",
  "IV",
  "saline",
] as const;

export const MAX_KEYTERMS = 50;
export const MAX_RECORDING_SECONDS = 30;
export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB ceiling for 30 s clip

export const TRANSCRIBE_MODES = ["codemix", "transcribe", "translate"] as const;
export type TranscribeMode = (typeof TRANSCRIBE_MODES)[number];

export const transcribeMetaSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
  mode: z.enum(TRANSCRIBE_MODES).default("codemix"),
  languageCode: z.enum(SUPPORTED_LANGUAGES).optional(),
});

export const extractRequestSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
  transcript: z
    .string()
    .trim()
    .min(1, "Transcript is required.")
    .max(2000, "Transcript is too long."),
});

export const extractedOrderSchema = z.object({
  drug_name: z.string().nullable(),
  dose: z.string().nullable(),
  route: z.string().nullable(),
  times: z.array(z.string()),
  food: z.enum(FOOD_OPTIONS).nullable(),
  days: z.number().int().nullable(),
  unclear: z.array(z.string()),
});

export type ExtractedOrder = z.infer<typeof extractedOrderSchema>;

export const ORDER_EXTRACT_JSON_SCHEMA = {
  name: "order_extract",
  strict: true,
  schema: {
    type: "object",
    properties: {
      drug_name: { type: ["string", "null"] },
      dose: { type: ["string", "null"] },
      route: { type: ["string", "null"] },
      times: { type: "array", items: { type: "string" } },
      food: { type: ["string", "null"], enum: ["before", "after", "any", null] },
      days: { type: ["integer", "null"] },
      unclear: { type: "array", items: { type: "string" } },
    },
    required: ["drug_name", "dose", "route", "times", "food", "days", "unclear"],
    additionalProperties: false,
  },
} as const;

export const ORDER_EXTRACT_SYSTEM_PROMPT = `You extract a structured hospital medication order from a doctor's dictated transcript (English or Hinglish/codemix).
Rules:
- Extract ONLY what the doctor explicitly stated.
- NEVER invent, guess, or infer a missing dose, drug name, route, or duration (days).
- Leave any unstated or doubtful field as null and add a short note to "unclear".
- Only put 24-hour "HH:MM" clock times in "times" when stated explicitly or implied by an explicit frequency word (OD / once a day = ["08:00"], BD / twice a day = ["08:00","20:00"], TDS / three times a day = ["08:00","14:00","20:00"]).
- "food" is "before", "after", "any", or null if not mentioned.

Examples:
Input: "Give paracetamol 500 mg oral twice a day after food for 5 days."
Output: {"drug_name":"Paracetamol","dose":"500 mg","route":"Oral","times":["08:00","20:00"],"food":"after","days":5,"unclear":[]}

Input: "Amoxicillin start karo, teen din ke liye."
Output: {"drug_name":"Amoxicillin","dose":null,"route":null,"times":[],"food":null,"days":3,"unclear":["dose not stated","route not stated","frequency/times not stated","food timing not stated"]}`;

const ALLOWED_MIME_BASE = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/aac",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
]);

const ALLOWED_EXTENSIONS = [".webm", ".mp4", ".m4a", ".aac", ".mp3", ".wav", ".ogg"];

export function baseMimeType(mime: string): string {
  return mime.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function isAllowedAudioMime(mime: string, filename = ""): boolean {
  const base = baseMimeType(mime);
  if (ALLOWED_MIME_BASE.has(base)) return true;
  if (!base || base === "application/octet-stream") {
    const lowerName = filename.trim().toLowerCase();
    return ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  }
  return false;
}

export function buildKeyterms(patientDrugs: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of [...patientDrugs, ...DEFAULT_KEYTERMS]) {
    const cleaned = raw.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
    if (result.length >= MAX_KEYTERMS) break;
  }

  return result;
}

export function normalizeExtractedOrder(raw: unknown): ExtractedOrder {
  const parsed = extractedOrderSchema.parse(raw);
  const unclear = [...parsed.unclear.map((u) => u.trim()).filter(Boolean)];

  const validTimes: string[] = [];
  for (const t of parsed.times) {
    const trimmed = t.trim();
    if (TIME_HHMM_REGEX.test(trimmed)) {
      if (!validTimes.includes(trimmed)) validTimes.push(trimmed);
    } else if (trimmed) {
      unclear.push(`Invalid time "${trimmed}" — please confirm HH:MM.`);
    }
  }
  validTimes.sort();

  let days = parsed.days;
  if (days !== null && (days < 1 || days > 90)) {
    unclear.push(`Duration "${days} days" is out of range (1–90).`);
    days = null;
  }

  const trimOrNull = (val: string | null): string | null => {
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  return {
    drug_name: trimOrNull(parsed.drug_name),
    dose: trimOrNull(parsed.dose),
    route: trimOrNull(parsed.route),
    times: validTimes,
    food: parsed.food,
    days,
    unclear: Array.from(new Set(unclear)),
  };
}

export type FrequencyPresetKey = keyof typeof FREQUENCY_PRESETS;

/**
 * Deterministic code-table fallback for explicit frequency words when the model leaves `times` empty.
 * Never infers dose or duration.
 */
export function expandFrequencyDefaults(
  transcript: string,
  currentTimes: string[],
): { times: string[]; appliedPreset: FrequencyPresetKey | null } {
  if (currentTimes.length > 0) {
    return { times: currentTimes, appliedPreset: null };
  }

  const text = transcript.toLowerCase();

  if (/\b(tds|tid|three times a day|thrice a day|thrice daily|3 times a day)\b/.test(text)) {
    return { times: [...FREQUENCY_PRESETS.TDS], appliedPreset: "TDS" };
  }
  if (/\b(bd|bid|twice a day|twice daily|2 times a day|two times a day)\b/.test(text)) {
    return { times: [...FREQUENCY_PRESETS.BD], appliedPreset: "BD" };
  }
  if (/\b(od|once a day|once daily|1 time a day)\b/.test(text)) {
    return { times: [...FREQUENCY_PRESETS.OD], appliedPreset: "OD" };
  }

  return { times: currentTimes, appliedPreset: null };
}
