import { z } from "zod";
import { PATIENT_DOCUMENTS_BUCKET } from "./constants";

export { PATIENT_DOCUMENTS_BUCKET };
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

export const DOCUMENT_CATEGORIES = [
  "identity_proof",
  "admission_consent",
  "insurance_referral",
  "lab_report",
  "imaging_report",
  "discharge_summary",
  "prescription_record",
  "other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  identity_proof: "Identity proof",
  admission_consent: "Signed admission / consent",
  insurance_referral: "Insurance / referral",
  lab_report: "Lab report",
  imaging_report: "Imaging report",
  discharge_summary: "Discharge summary",
  prescription_record: "Prescription record",
  other: "Other",
};

export const DOCUMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type DocumentMimeType = (typeof DOCUMENT_MIME_TYPES)[number];

export const DOCUMENT_MIME_LABELS: Record<DocumentMimeType, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG",
  "image/png": "PNG",
};

export function isAllowedDocumentMime(value: string): value is DocumentMimeType {
  return (DOCUMENT_MIME_TYPES as readonly string[]).includes(value);
}

export const uploadIntentSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
  category: z.enum(DOCUMENT_CATEGORIES, "Select a document category."),
  label: z
    .string()
    .trim()
    .min(1, "Document label is required.")
    .max(140, "Document label is too long."),
  documentId: z.uuid("Invalid document ID.").nullable().optional(),
  fileName: z
    .string()
    .trim()
    .min(1, "File name is required.")
    .max(255, "File name is too long."),
  mimeType: z.enum(DOCUMENT_MIME_TYPES, "Upload a PDF, JPEG, or PNG file."),
  sizeBytes: z.coerce
    .number()
    .int("Invalid file size.")
    .min(1, "File is empty.")
    .max(MAX_DOCUMENT_BYTES, "File must be 10 MB or smaller."),
});
export type UploadIntentInput = z.infer<typeof uploadIntentSchema>;

export const finalizeDocumentSchema = z.object({
  versionId: z.uuid("Invalid document version ID."),
});

export const documentReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Reason is required.")
    .max(500, "Reason is too long."),
});

/** Magic-byte sniffing for the only allowed patient-document formats. */
export function detectDocumentMime(bytes: Uint8Array): DocumentMimeType | null {
  if (bytes.length >= 5) {
    const isPdf =
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d;
    if (isPdf) return "application/pdf";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

export type UploadValidationResult =
  | { ok: true; mimeType: DocumentMimeType; sizeBytes: number }
  | { ok: false; reason: string };

export function validateUploadedDocument(params: {
  declaredMime: string;
  bytes: Uint8Array;
  actualSize?: number;
}): UploadValidationResult {
  const sizeBytes = params.actualSize ?? params.bytes.byteLength;
  if (sizeBytes <= 0) {
    return { ok: false, reason: "Uploaded file is empty." };
  }
  if (sizeBytes > MAX_DOCUMENT_BYTES) {
    return { ok: false, reason: "Uploaded file exceeds 10 MB." };
  }
  if (!isAllowedDocumentMime(params.declaredMime)) {
    return { ok: false, reason: "Declared file type is not allowed." };
  }
  const detected = detectDocumentMime(params.bytes);
  if (!detected) {
    return { ok: false, reason: "File contents are not a PDF, JPEG, or PNG." };
  }
  if (detected !== params.declaredMime) {
    return { ok: false, reason: "File contents do not match the declared file type." };
  }
  return { ok: true, mimeType: detected, sizeBytes };
}
