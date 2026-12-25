import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./constants";
import { renderFullSchedule, type TemplateOrder } from "./templates";

export const draftInstructionSchema = z.object({
  patientId: z.uuid("Invalid patient ID."),
  language: z.enum(SUPPORTED_LANGUAGES),
  adviceEn: z.string().trim().max(2000, "Advice is too long.").optional().default(""),
  demoTamper: z.boolean().optional().default(false),
});

export const publishInstructionSchema = z.object({
  id: z.uuid("Invalid instruction ID."),
});

export type DraftInstructionInput = z.infer<typeof draftInstructionSchema>;
export type PublishInstructionInput = z.infer<typeof publishInstructionSchema>;

/**
 * Checks whether the English source stored on a draft still matches the patient's
 * current active orders. Used by publish as a second layer beside the DB stale trigger.
 */
export function draftSourceMatchesActiveOrders(
  sourceEn: string,
  activeOrders: TemplateOrder[],
): boolean {
  if (activeOrders.length === 0) return false;
  const scheduleEn = renderFullSchedule(activeOrders, "en-IN");
  return sourceEn === scheduleEn || sourceEn.startsWith(`${scheduleEn}\n`);
}
