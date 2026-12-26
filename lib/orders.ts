import { z } from "zod";

export const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const FREQUENCY_PRESETS = {
  OD: ["08:00"],
  BD: ["08:00", "20:00"],
  TDS: ["08:00", "14:00", "20:00"],
} as const;

export const ROUTE_OPTIONS = ["Oral", "IV", "IM", "SC", "Topical", "Inhaled"] as const;

export const FOOD_OPTIONS = ["before", "after", "any"] as const;
export type FoodTiming = (typeof FOOD_OPTIONS)[number];

export const ORDER_STATUSES = ["prescribed", "dispensed", "completed", "stopped"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ACTIVE_ORDER_STATUSES = ["prescribed", "dispensed"] as const;

export function isActiveOrderStatus(status: string): boolean {
  return status === "prescribed" || status === "dispensed";
}

export const DOSE_STATUSES = ["due", "given", "held", "missed", "cancelled"] as const;
export type DoseStatus = (typeof DOSE_STATUSES)[number];

export const RECORD_DOSE_STATUSES = ["given", "held", "missed"] as const;
export type RecordDoseStatus = (typeof RECORD_DOSE_STATUSES)[number];

export const OVERDUE_THRESHOLD_MS = 30 * 60 * 1000;

export const createOrderSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
  drugName: z.string().trim().min(1, "Drug name is required.").max(120),
  dose: z.string().trim().min(1, "Dose is required.").max(80),
  route: z.string().trim().min(1, "Route is required.").max(40),
  times: z
    .array(z.string().trim().regex(TIME_HHMM_REGEX, "Use 24-hour HH:MM format (e.g. 08:00)."))
    .min(1, "Add at least one dose time.")
    .max(8, "Maximum 8 dose times per day.")
    .transform((list) => Array.from(new Set(list)).sort()),
  food: z.enum(FOOD_OPTIONS).default("any"),
  days: z.coerce.number().int().min(1, "Minimum 1 day.").max(90, "Maximum 90 days."),
  acknowledgedWarnings: z.boolean().optional().default(false),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const dispenseOrderSchema = z.object({
  collectorName: z
    .string()
    .trim()
    .min(1, "Collector name is required.")
    .max(120, "Collector name is too long."),
});

export const recordDoseSchema = z
  .object({
    status: z.enum(RECORD_DOSE_STATUSES),
    reason: z.string().trim().max(300).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== "given" && !data.reason) {
      ctx.addIssue({
        code: "custom",
        path: ["reason"],
        message: "Reason is required when marking a dose held or missed.",
      });
    }
  });

export interface OrderWarning {
  kind: "allergy" | "duplicate";
  label: string;
  detail: string;
}

export function normalizeDrugName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Simple name match (NOT a clinical interaction checker).
 * Checks drug name against recorded patient allergies and active (prescribed/dispensed) orders.
 */
export function findOrderWarnings(
  drugName: string,
  allergies: string[] | null | undefined,
  activeDrugNames: string[],
): OrderWarning[] {
  const warnings: OrderWarning[] = [];
  const target = normalizeDrugName(drugName);
  if (!target) return warnings;

  for (const rawAllergy of allergies ?? []) {
    const allergy = normalizeDrugName(rawAllergy);
    if (!allergy) continue;
    if (target.includes(allergy) || allergy.includes(target)) {
      warnings.push({
        kind: "allergy",
        label: `Allergy name match: ${rawAllergy.trim()}`,
        detail: `Drug "${drugName.trim()}" matches recorded allergy "${rawAllergy.trim()}". Verify before confirming.`,
      });
    }
  }

  for (const rawActive of activeDrugNames) {
    const active = normalizeDrugName(rawActive);
    if (!active) continue;
    if (target === active || target.includes(active) || active.includes(target)) {
      warnings.push({
        kind: "duplicate",
        label: `Active order match: ${rawActive.trim()}`,
        detail: `Patient already has an active order for "${rawActive.trim()}". Verify this is not a duplicate.`,
      });
      break;
    }
  }

  return warnings;
}

/**
 * Finds recorded allergies that match any currently active drug name.
 * Shared by doctor and nurse panels so conflict logic stays in one place.
 */
export function findAllergyConflicts(
  allergies: string[] | null | undefined,
  activeDrugNames: string[],
): OrderWarning[] {
  const seen = new Set<string>();
  const conflicts: OrderWarning[] = [];
  for (const drug of activeDrugNames) {
    for (const warning of findOrderWarnings(drug, allergies, [])) {
      const key = `${normalizeDrugName(drug)}|${warning.label.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      conflicts.push(warning);
    }
  }
  return conflicts;
}

export function isDoseOverdue(
  status: string,
  dueAtIso: string,
  nowMs: number = Date.now(),
): boolean {
  if (status !== "due") return false;
  const dueMs = Date.parse(dueAtIso);
  if (Number.isNaN(dueMs)) return false;
  return nowMs - dueMs > OVERDUE_THRESHOLD_MS;
}

export function formatFoodTiming(food: string): string {
  if (food === "before") return "before food";
  if (food === "after") return "after food";
  return "with or without food";
}

const timeISTFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateTimeISTFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatTimeIST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return timeISTFormatter.format(date);
}

export function formatDateTimeIST(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return dateTimeISTFormatter.format(date);
}
