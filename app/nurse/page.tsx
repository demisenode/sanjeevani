import { redirect } from "next/navigation";
import { type NurseClinicalNote } from "@/components/nurse-clinical-notes";
import { NurseQuestionsInbox, type InboxQuestion } from "@/components/nurse-questions-inbox";
import { NurseWorkspace, type NurseDose } from "@/components/nurse-workspace";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

function getDoseWindowStartIso(): string {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.role !== "nurse") redirect(roleHomePath(session.role));

  const supabase = await createSupabaseServerClient();
  const doseWindowStart = getDoseWindowStartIso();
  const [
    { data: patients },
    { data: dueDoseRows },
    { data: recordedDoseRows },
    { data: questionRows },
    { data: patientNoteRows, error: clinicalNotesError },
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
      .eq("status", "due")
      .order("due_at", { ascending: true }),
    supabase
      .from("dose_events")
      .select(
        "id, order_id, due_at, status, reason, recorded_at, medication_orders(patient_id, drug_name, dose, route, food, status)",
      )
      .in("status", ["given", "held", "missed"])
      .gte("due_at", doseWindowStart)
      .order("recorded_at", { ascending: false })
      .limit(150),
    supabase
      .from("questions")
      .select(
        "id, patient_id, language, original_text, english_text, urgent, status, reply_en, reply_translated, reply_back_translation, created_at, replied_at",
      )
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("patients")
      .select(
        "id, clinical_notes(id, author_id, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text, ai_feedback, ai_feedback_at, created_at)",
      )
      .eq("status", "admitted")
      .order("bed_number")
      .order("created_at", { referencedTable: "clinical_notes", ascending: false })
      .order("id", { referencedTable: "clinical_notes", ascending: false })
      .limit(10, { referencedTable: "clinical_notes" }),
    supabase.from("staff_profiles").select("id, full_name"),
  ]);

  const doseRows = [...(dueDoseRows ?? []), ...(recordedDoseRows ?? [])];

  const staffNameById = new Map<string, string>(
    (staffRows ?? []).map((profile) => [profile.id, profile.full_name]),
  );

  const clinicalNotesByPatient: Record<string, NurseClinicalNote[]> = Object.fromEntries(
    (clinicalNotesError ? [] : patientNoteRows ?? []).map(({ id, clinical_notes }) => [
      id,
      clinical_notes.map(({ author_id, ...note }) => ({
        ...note,
        author_name: staffNameById.get(author_id) ?? "Staff",
      })),
    ]),
  );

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
          clinicalNotesByPatient={clinicalNotesByPatient}
        />
        <NurseQuestionsInbox questions={questions} />
      </div>
    </StaffShell>
  );
}
