import {
  clinicalNoteFeedbackSchema,
  type ClinicalNoteFeedback,
} from "@/lib/clinical-notes";
import { chatCompletionJson } from "@/lib/sarvam/client";

export const NOTE_FEEDBACK_JSON_SCHEMA = {
  name: "clinical_note_feedback",
  strict: true,
  schema: {
    type: "object",
    properties: {
      completeness: {
        type: "string",
        enum: ["complete", "needs_detail"],
      },
      summary: { type: "string" },
      missingElements: {
        type: "array",
        items: { type: "string" },
      },
      clinicalFlags: {
        type: "array",
        items: { type: "string" },
      },
      suggestedNote: {
        type: ["string", "null"],
      },
    },
    required: [
      "completeness",
      "summary",
      "missingElements",
      "clinicalFlags",
      "suggestedNote",
    ],
    additionalProperties: false,
  },
} as const;

export const NOTE_FEEDBACK_SYSTEM_PROMPT = `You are a clinical nursing handoff reviewer assisting ward nurses and doctors.
Evaluate a draft or saved shift handoff note and vitals against:
1. Vitals vs. Note consistency (e.g., low SpO2 < 92%, fever >= 38.0 C, hypotension < 90 systolic, hypertension >= 160 systolic, tachycardia > 110 or bradycardia < 50 without an intervention or escalation note).
2. SBAR completeness (Situation, Background, Assessment, Recommendation / next-shift action).
3. Recent vitals/note trends provided in context.
4. Active medication orders provided in context.

Rules:
- Be concise, practical, and non-judgmental.
- Never invent patient facts, diagnoses, or vitals not present in the input.
- Put any missing SBAR items in "missingElements" (max 4 short items).
- Put any vitals/trend/medication mismatches or red flags in "clinicalFlags" (max 4 short items).
- Set "completeness" to "complete" if the note is clear, safe, and actionable; otherwise "needs_detail".
- Only provide "suggestedNote" when "completeness" is "needs_detail" (a concise improved draft using only known facts, with "[specify ...]" placeholders if needed); otherwise set "suggestedNote" to null.`;

export interface NoteFeedbackContext {
  patientName: string;
  bedNumber: string;
  vitals: {
    bpSystolic?: number | null;
    bpDiastolic?: number | null;
    pulse?: number | null;
    tempC?: number | null;
    spo2?: number | null;
  };
  noteText: string | null;
  recentNotes: Array<{
    created_at: string;
    bp_systolic: number | null;
    bp_diastolic: number | null;
    pulse: number | null;
    temp_c: number | string | null;
    spo2: number | null;
    note_text: string | null;
  }>;
  activeMedications: Array<{
    drug_name: string;
    dose: string | null;
    status: string;
  }>;
}

export async function generateClinicalNoteFeedback(
  ctx: NoteFeedbackContext,
): Promise<ClinicalNoteFeedback> {
  const userPrompt = JSON.stringify({
    patient: {
      name: ctx.patientName,
      bed: ctx.bedNumber,
    },
    currentEntry: {
      vitals: ctx.vitals,
      noteText: ctx.noteText,
    },
    recentHistory: ctx.recentNotes,
    activeMedications: ctx.activeMedications,
  });

  const raw = await chatCompletionJson<unknown>({
    systemPrompt: NOTE_FEEDBACK_SYSTEM_PROMPT,
    userPrompt,
    jsonSchema: NOTE_FEEDBACK_JSON_SCHEMA,
  });

  return clinicalNoteFeedbackSchema.parse(raw);
}
