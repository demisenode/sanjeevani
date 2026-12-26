import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./constants";
import { isActiveOrderStatus } from "./orders";

export const RECEPTION_HOME = "/reception";

export function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export const QUERY_CATEGORIES = [
  "general",
  "admission",
  "documents",
  "discharge",
  "billing",
  "appointment",
  "other",
] as const;
export type QueryCategory = (typeof QUERY_CATEGORIES)[number];

export const QUERY_CATEGORY_LABELS: Record<QueryCategory, string> = {
  general: "General",
  admission: "Admission",
  documents: "Documents",
  discharge: "Discharge",
  billing: "Billing / payment query",
  appointment: "Appointment",
  other: "Other",
};

export const QUERY_STATUSES = ["open", "resolved", "referred_clinical"] as const;
export type QueryStatus = (typeof QUERY_STATUSES)[number];

export const QUERY_STATUS_LABELS: Record<QueryStatus, string> = {
  open: "Open",
  resolved: "Resolved",
  referred_clinical: "Referred to clinical team",
};

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : null));

const requiredText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} is too long.`);

export const createAdmissionSchema = z
  .object({
    patientId: z.uuid("Invalid patient ID.").nullable().optional(),
    fullName: z
      .string()
      .trim()
      .max(140, "Full name is too long.")
      .optional()
      .default(""),
    age: z.coerce
      .number()
      .int("Age must be a whole number.")
      .min(0, "Age must be between 0 and 130.")
      .max(130, "Age must be between 0 and 130.")
      .nullable()
      .optional(),
    phone: z.string().trim().max(30, "Phone number is too long.").optional().default(""),
    attendantName: optionalTrimmed(140),
    attendantPhone: optionalTrimmed(30),
    language: z.enum(SUPPORTED_LANGUAGES, "Select a supported language."),
    bedId: z.uuid("Select an available bed."),
  })
  .superRefine((data, ctx) => {
    if (data.patientId) return;
    if (!data.fullName) {
      ctx.addIssue({ code: "custom", path: ["fullName"], message: "Full name is required." });
    }
    if (data.age === null || data.age === undefined) {
      ctx.addIssue({ code: "custom", path: ["age"], message: "Age is required." });
    }
    if (!data.phone) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Phone is required." });
    }
  });
export type CreateAdmissionInput = z.infer<typeof createAdmissionSchema>;

export const updateIdentitySchema = z.object({
  fullName: requiredText("Full name", 140),
  age: z.coerce
    .number()
    .int("Age must be a whole number.")
    .min(0, "Age must be between 0 and 130.")
    .max(130, "Age must be between 0 and 130."),
  phone: requiredText("Phone", 30),
  attendantName: optionalTrimmed(140),
  attendantPhone: optionalTrimmed(30),
  language: z.enum(SUPPORTED_LANGUAGES, "Select a supported language."),
});
export type UpdateIdentityInput = z.infer<typeof updateIdentitySchema>;

export const transferBedSchema = z.object({
  bedId: z.uuid("Select an available bed."),
});

export const clearClinicalSchema = z.object({
  allergies: z
    .array(z.string().trim().max(80, "Allergy entry is too long."))
    .max(50, "Too many allergy entries.")
    .transform((list) => Array.from(new Set(list.filter((item) => item.length > 0)))),
  diagnosis: requiredText("Admitting diagnosis", 500),
});
export type ClearClinicalInput = z.infer<typeof clearClinicalSchema>;

export const withdrawReadySchema = z.object({
  reason: requiredText("Withdraw reason", 500),
});

export const createQuerySchema = z.object({
  category: z.enum(QUERY_CATEGORIES, "Select a query category."),
  note: requiredText("Query note", 2000),
  admissionId: z.uuid("Invalid admission ID.").nullable().optional(),
  callerName: optionalTrimmed(140),
  callerPhone: optionalTrimmed(30),
  assigneeId: z.uuid("Invalid assignee.").nullable().optional(),
});
export type CreateQueryInput = z.infer<typeof createQuerySchema>;

export const updateQuerySchema = createQuerySchema;
export type UpdateQueryInput = z.infer<typeof updateQuerySchema>;

export const queryActionSchema = z.object({
  note: requiredText("Note", 2000),
});

// ---------------------------------------------------------------------------
// Pure workflow helpers (unit tested)
// ---------------------------------------------------------------------------
export interface ChecklistWarning {
  kind: "identity_proof" | "admission_consent";
  label: string;
  detail: string;
}

/**
 * Missing ID proof and signed admission/consent are warnings only and never
 * block admission, clinical clearance, or discharge.
 */
export function getDocumentChecklistWarnings(
  readyCategories: Iterable<string>,
): ChecklistWarning[] {
  const present = new Set(readyCategories);
  const warnings: ChecklistWarning[] = [];
  if (!present.has("identity_proof")) {
    warnings.push({
      kind: "identity_proof",
      label: "ID proof missing",
      detail: "No verified ID proof document is on file for this stay.",
    });
  }
  if (!present.has("admission_consent")) {
    warnings.push({
      kind: "admission_consent",
      label: "Signed admission / consent missing",
      detail: "No signed admission or consent document is on file for this stay.",
    });
  }
  return warnings;
}

export interface DischargeReadyGateInput {
  status: string;
  clinicallyCleared: boolean;
  activeOrderCount: number;
}

export function canMarkDischargeReady(input: DischargeReadyGateInput): {
  allowed: boolean;
  reason: string | null;
} {
  if (input.status !== "admitted") {
    return { allowed: false, reason: "Stay is not admitted." };
  }
  if (!input.clinicallyCleared) {
    return { allowed: false, reason: "Clinical clearance is required first." };
  }
  if (input.activeOrderCount > 0) {
    return {
      allowed: false,
      reason: "Active prescribed or dispensed medication orders remain.",
    };
  }
  return { allowed: true, reason: null };
}

export interface DischargeExecutionGateInput extends DischargeReadyGateInput {
  dischargeReady: boolean;
  dueDoseCount: number;
}

export function canExecuteDischarge(input: DischargeExecutionGateInput): {
  allowed: boolean;
  reason: string | null;
} {
  const readyGate = canMarkDischargeReady(input);
  if (!readyGate.allowed) return readyGate;
  if (!input.dischargeReady) {
    return { allowed: false, reason: "Doctor must mark the stay discharge-ready first." };
  }
  if (input.dueDoseCount > 0) {
    return { allowed: false, reason: "Due doses remain for this stay." };
  }
  return { allowed: true, reason: null };
}

export function canCancelAdmission(input: {
  status: string;
  clinicallyCleared: boolean;
  activeOrderCount: number;
  guideCount: number;
  linkCount: number;
  questionCount: number;
}): { allowed: boolean; reason: string | null } {
  if (input.status !== "admitted") {
    return { allowed: false, reason: "Stay is not admitted." };
  }
  if (input.clinicallyCleared) {
    return { allowed: false, reason: "Clinically cleared stays cannot be cancelled." };
  }
  if (input.activeOrderCount > 0) {
    return { allowed: false, reason: "Active medication orders exist." };
  }
  if (input.guideCount > 0 || input.linkCount > 0 || input.questionCount > 0) {
    return { allowed: false, reason: "Guides, QR links, or family questions exist." };
  }
  return { allowed: true, reason: null };
}

export function canTransitionQuery(
  status: string,
  action: "resolve" | "refer",
): boolean {
  return status === "open" && (action === "resolve" || action === "refer");
}

export function countActiveOrders(orders: ReadonlyArray<{ status: string }>): number {
  return orders.filter((order) => isActiveOrderStatus(order.status)).length;
}
