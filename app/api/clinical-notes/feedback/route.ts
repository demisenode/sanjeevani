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

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status, patients(full_name), ward_beds(label)")
    .eq("id", input.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "AI feedback is only available for admitted patients." },
      { status: 409 },
    );
  }
  const patientRow = (
    Array.isArray(admission.patients) ? admission.patients[0] : admission.patients
  ) as { full_name?: string } | null;
  const bedRow = (
    Array.isArray(admission.ward_beds) ? admission.ward_beds[0] : admission.ward_beds
  ) as { label?: string } | null;
  const patientName = patientRow?.full_name ?? "Patient";
  const bedNumber = bedRow?.label ?? "—";

  let beforeTimestamp: string | null = null;
  if (input.noteId) {
    const { data: targetNote, error: targetNoteError } = await supabase
      .from("clinical_notes")
      .select("created_at")
      .eq("id", input.noteId)
      .eq("admission_id", input.admissionId)
      .maybeSingle();
    if (targetNoteError || !targetNote) {
      return NextResponse.json(
        { error: "Clinical note not found for this admission." },
        { status: 404 },
      );
    }
    beforeTimestamp = targetNote.created_at;
  }

  let recentNotesQuery = supabase
    .from("clinical_notes")
    .select("created_at, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text")
    .eq("admission_id", input.admissionId)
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
      .eq("admission_id", input.admissionId)
      .in("status", ["prescribed", "dispensed"])
      .limit(15),
  ]);

  try {
    const feedback = await generateClinicalNoteFeedback({
      patientName,
      bedNumber,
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
      const { error: rpcError } = await supabase.rpc("save_clinical_note_feedback", {
        p_note: input.noteId,
        p_feedback: feedback,
      });
      if (rpcError) {
        console.error("[api/clinical-notes/feedback] save RPC failed:", rpcError);
        return NextResponse.json(
          { error: "Failed to save AI feedback to the clinical note." },
          { status: 500 },
        );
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
