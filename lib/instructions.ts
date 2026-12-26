import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./constants";
import { renderFullSchedule, type TemplateOrder } from "./templates";

export const TRANSLATION_MODES = ["formal", "modern-colloquial"] as const;
export type TranslationMode = (typeof TRANSLATION_MODES)[number];

export const draftInstructionSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
  language: z.enum(SUPPORTED_LANGUAGES),
  adviceEn: z.string().trim().max(2000, "Advice is too long.").optional().default(""),
  translationMode: z.enum(TRANSLATION_MODES).optional().default("formal"),
  demoTamper: z.boolean().optional().default(false),
});

export const publishInstructionSchema = z.object({
  id: z.uuid("Invalid instruction ID."),
});

export type DraftInstructionInput = z.infer<typeof draftInstructionSchema>;
export type PublishInstructionInput = z.infer<typeof publishInstructionSchema>;

export type SortableTemplateOrder = TemplateOrder & {
  id?: string;
  created_at?: string;
};

function compareOrdersDeterministically(
  a: SortableTemplateOrder,
  b: SortableTemplateOrder,
): number {
  if (a.created_at !== undefined && b.created_at !== undefined) {
    const aTime = Date.parse(a.created_at);
    const bTime = Date.parse(b.created_at);
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
      return aTime - bTime;
    }
    if (a.created_at !== b.created_at) {
      return a.created_at.localeCompare(b.created_at);
    }
  }
  if (a.id !== undefined && b.id !== undefined && a.id !== b.id) {
    return a.id.localeCompare(b.id);
  }
  return 0;
}

/**
 * Checks whether the English source stored on a draft still matches the patient's
 * current active orders. Used by publish as a second layer beside the DB stale trigger.
 */
export function draftSourceMatchesActiveOrders(
  sourceEn: string,
  activeOrders: SortableTemplateOrder[],
): boolean {
  if (activeOrders.length === 0) return false;
  const hasSortKeys = activeOrders.some(
    (order) => order.created_at !== undefined || order.id !== undefined,
  );
  const ordered = hasSortKeys
    ? [...activeOrders].sort(compareOrdersDeterministically)
    : activeOrders;
  const scheduleEn = renderFullSchedule(ordered, "en-IN");
  return sourceEn === scheduleEn || sourceEn.startsWith(`${scheduleEn}\n`);
}
