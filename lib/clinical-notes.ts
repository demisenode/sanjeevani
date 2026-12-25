import { z } from "zod";

const optionalInt = (label: string, min: number, max: number) =>
  z
    .number({ message: `${label} must be a number.` })
    .int(`${label} must be a whole number.`)
    .min(min, `${label} must be between ${min} and ${max}.`)
    .max(max, `${label} must be between ${min} and ${max}.`)
    .nullable()
    .optional();

export const createClinicalNoteSchema = z
  .object({
    patientId: z.uuid("Invalid patient ID."),
    bpSystolic: optionalInt("Systolic BP", 40, 300),
    bpDiastolic: optionalInt("Diastolic BP", 20, 200),
    pulse: optionalInt("Pulse", 20, 250),
    tempC: z
      .number({ message: "Temperature must be a number." })
      .min(30, "Temperature must be between 30 and 45 °C.")
      .max(45, "Temperature must be between 30 and 45 °C.")
      .nullable()
      .optional(),
    spo2: optionalInt("SpO2", 50, 100),
    noteText: z
      .string()
      .trim()
      .max(2000, "Handoff note is too long.")
      .nullable()
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasBpSystolic = data.bpSystolic !== null && data.bpSystolic !== undefined;
    const hasBpDiastolic = data.bpDiastolic !== null && data.bpDiastolic !== undefined;
    if (hasBpSystolic !== hasBpDiastolic) {
      ctx.addIssue({
        code: "custom",
        path: [hasBpSystolic ? "bpDiastolic" : "bpSystolic"],
        message: "Enter both systolic and diastolic blood pressure.",
      });
    }
    if (
      hasBpSystolic &&
      hasBpDiastolic &&
      (data.bpSystolic as number) <= (data.bpDiastolic as number)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["bpSystolic"],
        message: "Systolic BP must be higher than diastolic BP.",
      });
    }

    const hasVitals =
      hasBpSystolic ||
      hasBpDiastolic ||
      (data.pulse !== null && data.pulse !== undefined) ||
      (data.tempC !== null && data.tempC !== undefined) ||
      (data.spo2 !== null && data.spo2 !== undefined);
    const hasNote = Boolean(data.noteText && data.noteText.length > 0);

    if (!hasVitals && !hasNote) {
      ctx.addIssue({
        code: "custom",
        path: ["noteText"],
        message: "Enter at least one vital sign or a handoff note.",
      });
    }
  });

export type CreateClinicalNoteInput = z.infer<typeof createClinicalNoteSchema>;

export function canRecordClinicalNote(role: string | null | undefined): boolean {
  return role === "nurse" || role === "doctor";
}
