import { NextResponse } from "next/server";
import { createClinicalNoteSchema } from "@/lib/clinical-notes";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "nurse" && session.role !== "doctor") {
    return NextResponse.json(
      { error: "Only nurses or doctors can record vitals and handoff notes." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createClinicalNoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid vitals or handoff note." },
      { status: 400 },
    );
  }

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
      author_id: session.userId,
      bp_systolic: input.bpSystolic ?? null,
      bp_diastolic: input.bpDiastolic ?? null,
      pulse: input.pulse ?? null,
      temp_c: input.tempC ?? null,
      spo2: input.spo2 ?? null,
      note_text: input.noteText?.trim() ? input.noteText.trim() : null,
    })
    .select("id, patient_id, created_at")
    .single();

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  return NextResponse.json({ note }, { status: 201 });
}
