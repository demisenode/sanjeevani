import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { clinicalNoteFeedbackRequestSchema } from "@/lib/clinical-notes";
import { generateClinicalNoteFeedback } from "@/lib/sarvam/note-feedback";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["nurse", "doctor"],
    "Only nurses or doctors can request AI feedback on handoff notes.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, clinicalNoteFeedbackRequestSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id, full_name, bed_number, status")
    .eq("id", input.patientId)
    .single();

  if (patientError || !patient) {
    return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  }
  if (patient.status !== "admitted") {
    return NextResponse.json(
      { error: "AI feedback is only available for admitted patients." },
      { status: 409 },
    );
  }

  let beforeTimestamp: string | null = null;
  if (input.noteId) {
    const { data: targetNote } = await supabase
      .from("clinical_notes")
      .select("created_at")
      .eq("id", input.noteId)
      .eq("patient_id", input.patientId)
      .single();
    beforeTimestamp = targetNote?.created_at ?? null;
  }

  let recentNotesQuery = supabase
    .from("clinical_notes")
    .select("created_at, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text")
    .eq("patient_id", input.patientId)
    .order("created_at", { ascending: false })
    .limit(3);

  if (beforeTimestamp) {
    recentNotesQuery = recentNotesQuery.lt("created_at", beforeTimestamp);
  }

  const [{ data: recentNotes }, { data: activeMedications }] = await Promise.all([
    recentNotesQuery,
    supabase
      .from("medication_orders")
      .select("drug_name, dose, status")
      .eq("patient_id", input.patientId)
      .in("status", ["prescribed", "dispensed"])
      .limit(15),
  ]);

  try {
    const feedback = await generateClinicalNoteFeedback({
      patientName: patient.full_name,
      bedNumber: patient.bed_number,
      vitals: {
        bpSystolic: input.bpSystolic ?? null,
        bpDiastolic: input.bpDiastolic ?? null,
        pulse: input.pulse ?? null,
        tempC: input.tempC ?? null,
        spo2: input.spo2 ?? null,
      },
      noteText: input.noteText ?? null,
      recentNotes: recentNotes ?? [],
      activeMedications: activeMedications ?? [],
    });

    if (input.noteId) {
      const { error: updateError } = await supabase
        .from("clinical_notes")
        .update({
          ai_feedback: feedback,
          ai_feedback_at: new Date().toISOString(),
        })
        .eq("id", input.noteId)
        .eq("patient_id", input.patientId);

      if (updateError) {
        console.error("[api/clinical-notes/feedback] update failed:", updateError);
      }
    }

    return NextResponse.json({ feedback });
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI feedback failed.";
    return NextResponse.json(
      { error: `Could not generate AI feedback: ${message}` },
      { status: 502 },
    );
  }
}
