import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./constants";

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
