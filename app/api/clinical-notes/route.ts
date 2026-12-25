import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { createClinicalNoteSchema } from "@/lib/clinical-notes";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["nurse", "doctor"],
    "Only nurses or doctors can record vitals and handoff notes.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createClinicalNoteSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id, status")
    .eq("id", input.patientId)
    .single();

  if (patientError || !patient) {
    return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  }
  if (patient.status !== "admitted") {
    return NextResponse.json(
      { error: "Notes can only be recorded for admitted patients." },
      { status: 409 },
    );
  }

  const { data: note, error: insertError } = await supabase
    .from("clinical_notes")
    .insert({
      patient_id: input.patientId,
      author_id: auth.session.userId,
      bp_systolic: input.bpSystolic ?? null,
      bp_diastolic: input.bpDiastolic ?? null,
      pulse: input.pulse ?? null,
      temp_c: input.tempC ?? null,
      spo2: input.spo2 ?? null,
      note_text: input.noteText ? input.noteText : null,
    })
    .select("id, patient_id, created_at")
    .single();

  if (insertError) {
    console.error("[api/clinical-notes] insert failed:", insertError);
    return NextResponse.json(
      { error: "Failed to save clinical note." },
      { status: 500 },
    );
  }

  return NextResponse.json({ note }, { status: 201 });
}
