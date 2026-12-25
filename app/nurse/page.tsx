import { redirect } from "next/navigation";
import { type NurseClinicalNote } from "@/components/nurse-clinical-notes";
import { NurseQuestionsInbox, type InboxQuestion } from "@/components/nurse-questions-inbox";
import { NurseWorkspace, type NurseDose } from "@/components/nurse-workspace";
import { StaffShell } from "@/components/staff-shell";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session || session.role !== "nurse") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const [
    { data: patients },
    { data: doseRows },
    { data: questionRows },
    { data: clinicalNoteRows },
    { data: staffRows },
  ] = await Promise.all([
    supabase
      .from("patients")
      .select("id, bed_number, full_name, allergies, language")
      .eq("status", "admitted")
      .order("bed_number"),
    supabase
      .from("dose_events")
      .select(
        "id, order_id, due_at, status, reason, recorded_at, medication_orders(patient_id, drug_name, dose, route, food, status)",
      )
      .neq("status", "cancelled")
      .order("due_at", { ascending: true }),
    supabase
      .from("questions")
      .select(
        "id, patient_id, language, original_text, english_text, urgent, status, reply_en, reply_translated, reply_back_translation, created_at, replied_at",
      )
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("clinical_notes")
      .select(
        "id, patient_id, author_id, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("staff_profiles").select("id, full_name"),
  ]);

  const staffNameById = new Map<string, string>(
    (staffRows ?? []).map((profile) => [profile.id, profile.full_name]),
  );

  const clinicalNotes: NurseClinicalNote[] = (clinicalNoteRows ?? []).map((note) => ({
    id: note.id,
    patient_id: note.patient_id,
    bp_systolic: note.bp_systolic,
    bp_diastolic: note.bp_diastolic,
    pulse: note.pulse,
    temp_c: note.temp_c,
    spo2: note.spo2,
    note_text: note.note_text,
    created_at: note.created_at,
    author_name: staffNameById.get(note.author_id) ?? "Staff",
  }));

  const bedByPatientId = new Map<string, string>(
    (patients ?? []).map((p) => [p.id, p.bed_number]),
  );

  const questions: InboxQuestion[] = (questionRows ?? []).map((q) => ({
    ...q,
    bed_number: bedByPatientId.get(q.patient_id) ?? "—",
  }));

  const doses: NurseDose[] = (doseRows ?? [])
    .map((row) => {
      const order = Array.isArray(row.medication_orders)
        ? row.medication_orders[0]
        : row.medication_orders;
      if (!order) return null;
      return {
        id: row.id,
        order_id: row.order_id,
        patient_id: order.patient_id,
        drug_name: order.drug_name,
        dose: order.dose,
        route: order.route,
        food: order.food,
        order_status: order.status,
        due_at: row.due_at,
        status: row.status,
        reason: row.reason,
        recorded_at: row.recorded_at,
      };
    })
    .filter((item): item is NurseDose => item !== null);

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <NurseWorkspace
          patients={patients ?? []}
          doses={doses}
          clinicalNotes={clinicalNotes}
        />
        <NurseQuestionsInbox questions={questions} />
      </div>
    </StaffShell>
  );
}
