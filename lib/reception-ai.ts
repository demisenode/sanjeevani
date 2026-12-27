import { z } from "zod";
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from "./constants";
import { DOCUMENT_CATEGORIES, type DocumentCategory } from "./documents";
import { QUERY_CATEGORIES, type QueryCategory } from "./reception";

// ---------------------------------------------------------------------------
// Front-desk query triage (Sarvam Prism — decisions.create)
// ---------------------------------------------------------------------------
export const triageQueryRequestSchema = z.object({
  note: z
    .string()
    .trim()
    .min(3, "Enter at least a short query note first.")
    .max(2000, "Query note is too long."),
});

export const QUERY_TRIAGE_CRITERIA: Record<QueryCategory, string> = {
  general: "Hospital timings, visiting hours, ward directions, parking, or general front-desk info.",
  admission: "New admission, bed availability, ward transfer, attendant pass, or registration.",
  documents: "ID proof, consent form, insurance card, lab/imaging report upload, copy, or verification.",
  discharge: "Discharge timing, discharge clearance status, discharge summary copy, or exit pass.",
  billing: "Bill estimate, payment receipt, deposit, refund, or insurance claim/TPA query.",
  appointment: "OPD slot, follow-up date, doctor availability, or rescheduling.",
  other: "Anything that does not clearly fit the other front-desk categories.",
};

export const QUERY_URGENCY_LEVELS = ["Low", "Normal", "High"] as const;
export type QueryUrgencyLabel = (typeof QUERY_URGENCY_LEVELS)[number];

export interface QueryTriageSuggestion {
  category: QueryCategory;
  categoryConfidence: number;
  categoryProbability: number;
  shouldReferClinical: boolean;
  referProbability: number;
  urgencyScore: number;
  urgencyLabel: QueryUrgencyLabel;
}

export function urgencyLabelFromScore(score: number): QueryUrgencyLabel {
  if (score >= 1.35) return "High";
  if (score >= 0.65) return "Normal";
  return "Low";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isQueryCategory(value: unknown): value is QueryCategory {
  return typeof value === "string" && (QUERY_CATEGORIES as readonly string[]).includes(value);
}

export function parseQueryTriageResponse(response: unknown): QueryTriageSuggestion | null {
  if (!isRecord(response) || !isRecord(response.answers)) return null;
  const { category, refer_clinical: refer, urgency } = response.answers;
  if (!isRecord(category) || category.type !== "choice" || !isQueryCategory(category.choice)) {
    return null;
  }
  const probs = isRecord(category.probabilities) ? category.probabilities : {};
  const rawProb = probs[category.choice];
  const categoryProbability = typeof rawProb === "number" ? rawProb : 0;
  const categoryConfidence =
    typeof category.confidence === "number" ? category.confidence : 0;

  let referProbability = 0;
  if (isRecord(refer) && refer.type === "noul" && typeof refer.noul === "number") {
    referProbability = refer.noul;
  }

  let urgencyScore = 1;
  if (isRecord(urgency) && urgency.type === "score" && typeof urgency.score === "number") {
    urgencyScore = urgency.score;
  }

  return {
    category: category.choice,
    categoryConfidence,
    categoryProbability,
    shouldReferClinical: referProbability >= 0.55,
    referProbability,
    urgencyScore,
    urgencyLabel: urgencyLabelFromScore(urgencyScore),
  };
}

// ---------------------------------------------------------------------------
// Document Intelligence (Sarvam DocAI — classify + extract)
// ---------------------------------------------------------------------------
export const DOC_CLASSIFY_CATEGORIES: Array<{ type: DocumentCategory; description: string }> = [
  {
    type: "identity_proof",
    description: "Government ID card such as Aadhaar, PAN, passport, voter ID, or driving license.",
  },
  {
    type: "admission_consent",
    description: "Signed hospital admission form, general consent, or attendant authorization.",
  },
  {
    type: "insurance_referral",
    description: "Health insurance card, TPA pre-authorization, policy sheet, or doctor referral letter.",
  },
  {
    type: "lab_report",
    description: "Pathology, blood test, urine test, biochemistry, or microbiology laboratory report.",
  },
  {
    type: "imaging_report",
    description: "X-ray, CT scan, MRI, ultrasound, ECG, or radiology report.",
  },
  {
    type: "discharge_summary",
    description: "Hospital discharge summary or transfer summary document.",
  },
  {
    type: "prescription_record",
    description: "Printed or handwritten prescription sheet or OPD consultation slip.",
  },
  {
    type: "other",
    description: "Any other hospital, billing, or administrative document.",
  },
];

export const DOC_EXTRACT_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    document_type: {
      type: "string",
      description: "Short name of the document type printed on the page, e.g. Aadhaar card, Insurance card, Lab report.",
    },
    person_name: {
      type: "string",
      description: "Full name of the patient or cardholder printed on the document.",
    },
    age: {
      type: "integer",
      description: "Age in years if explicitly printed on the document.",
    },
    phone: {
      type: "string",
      description: "Phone or mobile number printed on the document.",
    },
    id_number_masked: {
      type: "string",
      description: "ID, policy, or reference number with all but the last 4 characters masked if sensitive.",
    },
    document_date: {
      type: "string",
      description: "Date printed on the document, preferably YYYY-MM-DD or as printed.",
    },
    issuer: {
      type: "string",
      description: "Issuing authority, hospital, lab, or insurer name printed on the document.",
    },
  },
});

export interface DocClassifySuggestion {
  category: DocumentCategory | null;
  classificationStatus: string;
  confidence: number | null;
  reviewRequired: boolean;
  reasoning: string | null;
}

export interface DocExtractedField {
  key: string;
  label: string;
  value: string;
  confidence: number | null;
}

export const EXTRACT_FIELD_LABELS: Record<string, string> = {
  document_type: "Document type",
  person_name: "Name on document",
  age: "Age",
  phone: "Phone",
  id_number_masked: "ID / ref (last 4)",
  document_date: "Document date",
  issuer: "Issuer / lab / hospital",
};

function isDocumentCategory(value: unknown): value is DocumentCategory {
  return typeof value === "string" && (DOCUMENT_CATEGORIES as readonly string[]).includes(value);
}

export function parseDocClassifyResult(payload: unknown): DocClassifySuggestion | null {
  if (!isRecord(payload) || !isRecord(payload.result)) return null;
  const result = payload.result;
  const rawType = result.type;
  return {
    category: isDocumentCategory(rawType) ? rawType : null,
    classificationStatus:
      typeof result.classification_status === "string" ? result.classification_status : "unknown",
    confidence: typeof result.confidence === "number" ? result.confidence : null,
    reviewRequired: Boolean(result.review_required ?? true),
    reasoning: typeof result.reasoning === "string" && result.reasoning.trim() ? result.reasoning.trim() : null,
  };
}

export function maskIdNumber(value: string): string {
  const trimmed = value.trim();
  const alnum = trimmed.replace(/[^a-zA-Z0-9]/g, "");
  if (alnum.length <= 4) return alnum ? `XXXX-${alnum}` : "";
  return `XXXX-${alnum.slice(-4)}`;
}

export function safeSarvamErrorSummary(err: unknown): {
  statusCode: number | null;
  message: string;
} {
  if (!err || typeof err !== "object") {
    return { statusCode: null, message: String(err) };
  }
  const record = err as Record<string, unknown>;
  const statusCode =
    typeof record.statusCode === "number"
      ? record.statusCode
      : typeof record.status === "number"
        ? record.status
        : null;
  const message =
    typeof record.message === "string"
      ? record.message.slice(0, 200)
      : "Sarvam request failed";
  return { statusCode, message };
}

export function parseDocExtractResult(payload: unknown): DocExtractedField[] {
  if (!isRecord(payload) || !isRecord(payload.result)) return [];
  const result = payload.result;
  const annotations = isRecord(payload.annotations) ? payload.annotations : {};
  const fields: DocExtractedField[] = [];

  for (const [key, label] of Object.entries(EXTRACT_FIELD_LABELS)) {
    const rawValue = result[key];
    if (rawValue === null || rawValue === undefined) continue;
    const rawText = String(rawValue).trim();
    if (!rawText) continue;
    const value = key === "id_number_masked" ? maskIdNumber(rawText) : rawText;
    if (!value) continue;
    const annotation = annotations[key];
    const confidence =
      isRecord(annotation) && typeof annotation.confidence === "number"
        ? annotation.confidence
        : null;
    fields.push({ key, label, value, confidence });
  }
  return fields;
}

function normalizeNameTokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

export interface NameMatchResult {
  status: "match" | "partial" | "mismatch" | "unknown";
  message: string | null;
}

export function checkPatientNameMatch(
  extractedName: string | null | undefined,
  stayPatientName: string | null | undefined,
): NameMatchResult {
  if (!extractedName || !stayPatientName) {
    return { status: "unknown", message: null };
  }
  const left = normalizeNameTokens(extractedName);
  const right = normalizeNameTokens(stayPatientName);
  if (left.length === 0 || right.length === 0) {
    return { status: "unknown", message: null };
  }

  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  const longerSet = new Set(longer);
  const hits = shorter.filter((token) => longerSet.has(token)).length;

  if (hits === shorter.length) {
    return { status: "match", message: null };
  }
  if (hits / shorter.length >= 0.5) {
    return {
      status: "partial",
      message: `Partial name match ("${extractedName}" vs "${stayPatientName}"). Check carefully before verifying.`,
    };
  }
  return {
    status: "mismatch",
    message: `Name mismatch ("${extractedName}" vs "${stayPatientName}"). Confirm this belongs to the patient.`,
  };
}

export const DOC_AI_TERMINAL_STATUSES = new Set([
  "completed",
  "partially_completed",
  "failed",
  "rejected",
]);

export function isDocAiTerminalStatus(status: string): boolean {
  return DOC_AI_TERMINAL_STATUSES.has(status);
}

export const docAiJobKindSchema = z.enum(["classify", "extract"]);
export type DocAiJobKind = z.infer<typeof docAiJobKindSchema>;

// ---------------------------------------------------------------------------
// Reception Dictate (Sarvam Dictate — POST /v2/dictate, distinct from STT)
// ---------------------------------------------------------------------------
export const dictateTargetSchema = z.enum(["query", "admission"]);
export type DictateTarget = z.infer<typeof dictateTargetSchema>;

export const MAX_DICTATE_AUDIO_BYTES = 10_000_000;

export function toDictateLanguageCode(code?: string | null): string {
  if (!code || code === "auto") return "auto";
  // Dictate API uses ISO 639-1 `or-IN` for Odia whereas Bulbul/Mayura use `od-IN`.
  if (code === "od-IN") return "or-IN";
  return code;
}

export function fromDictateLanguageCode(code?: string | null): SupportedLanguage | null {
  if (!code) return null;
  const normalized = code === "or-IN" ? "od-IN" : code;
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(normalized)
    ? (normalized as SupportedLanguage)
    : null;
}

export const ADMISSION_DICTATE_OUTPUT_RULES =
  'Return JSON only: {"full_name": string | null, "age": integer | null, "phone": string | null, "attendant_name": string | null, "attendant_phone": string | null, "language": "hi-IN"|"en-IN"|"bn-IN"|"gu-IN"|"kn-IN"|"ml-IN"|"mr-IN"|"od-IN"|"pa-IN"|"ta-IN"|"te-IN"|null}. Use null for any field not spoken. Never invent details.';

export interface AdmissionDictateDraft {
  fullName: string | null;
  age: number | null;
  phone: string | null;
  attendantName: string | null;
  attendantPhone: string | null;
  language: SupportedLanguage | null;
}

export function parseAdmissionDictateOutput(output: unknown): AdmissionDictateDraft | null {
  let obj: unknown = output;
  // Sarvam Dictate returns `output` as `{ text, degraded, usage }` (not a bare JSON string).
  if (isRecord(obj) && typeof obj.text === "string" && !("full_name" in obj)) {
    obj = obj.text;
  }
  if (typeof obj === "string") {
    const cleaned = obj.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    try {
      obj = JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
  if (!isRecord(obj)) return null;

  const str = (key: string, max: number): string | null => {
    const v = obj[key];
    if (typeof v !== "string") return null;
    const t = v.trim();
    return t.length > 0 ? t.slice(0, max) : null;
  };

  let age: number | null = null;
  const rawAge = obj.age;
  if (typeof rawAge === "number" && Number.isFinite(rawAge)) {
    const rounded = Math.round(rawAge);
    if (rounded >= 0 && rounded <= 130) age = rounded;
  } else if (typeof rawAge === "string" && /^\d{1,3}$/.test(rawAge.trim())) {
    const n = Number(rawAge.trim());
    if (n >= 0 && n <= 130) age = n;
  }

  const language = fromDictateLanguageCode(typeof obj.language === "string" ? obj.language : null);

  const draft: AdmissionDictateDraft = {
    fullName: str("full_name", 140),
    age,
    phone: str("phone", 30),
    attendantName: str("attendant_name", 140),
    attendantPhone: str("attendant_phone", 30),
    language,
  };

  const hasAny =
    draft.fullName !== null ||
    draft.age !== null ||
    draft.phone !== null ||
    draft.attendantName !== null ||
    draft.attendantPhone !== null ||
    draft.language !== null;

  return hasAny ? draft : null;
}
