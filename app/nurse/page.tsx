import { redirect } from "next/navigation";
import { type NurseClinicalNote } from "@/components/nurse-clinical-notes";
import { type InboxQuestion } from "@/components/nurse-questions-inbox";
import { NurseWorkspace, type NurseDose, type NursePatient } from "@/components/nurse-workspace";
import type { PatientDocumentRow } from "@/components/patient-documents-panel";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

function getDoseWindowStartIso(): string {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.mustResetPassword) redirect("/reset-password");
  if (session.role !== "nurse") redirect(roleHomePath(session.role));

  const supabase = await createSupabaseServerClient();
  const doseWindowStart = getDoseWindowStartIso();
  const [
    { data: admissionRows },
    { data: dueDoseRows },
    { data: recordedDoseRows },
    { data: questionRows },
    { data: activeOrderRows },
    { data: documentRows },
    { data: staffRows },
  ] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "id, patient_id, language, allergies, admitting_diagnosis, clinically_cleared_at, discharge_ready_at, patients!inner(full_name), ward_beds!inner(label), clinical_notes(id, author_id, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text, ai_feedback, ai_feedback_at, created_at)",
      )
      .eq("status", "admitted")
      .order("created_at", { referencedTable: "clinical_notes", ascending: false })
      .order("id", { referencedTable: "clinical_notes", ascending: false })
      .limit(10, { referencedTable: "clinical_notes" }),
    supabase
      .from("dose_events")
      .select(
        "id, order_id, due_at, status, reason, recorded_at, medication_orders(admission_id, drug_name, dose, route, food, status)",
      )
      .eq("status", "due")
      .order("due_at", { ascending: true }),
    supabase
      .from("dose_events")
      .select(
        "id, order_id, due_at, status, reason, recorded_at, medication_orders(admission_id, drug_name, dose, route, food, status)",
      )
      .in("status", ["given", "held", "missed"])
      .gte("due_at", doseWindowStart)
      .order("recorded_at", { ascending: false })
      .limit(150),
    supabase
      .from("questions")
      .select(
        "id, admission_id, language, original_text, english_text, urgent, status, reply_en, reply_translated, reply_back_translation, created_at, replied_at, admissions(ward_beds(label))",
      )
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("medication_orders")
      .select("admission_id, drug_name")
      .in("status", ["prescribed", "dispensed"]),
    supabase
      .from("patient_documents")
      .select(
        "id, admission_id, category, label, created_at, patient_document_versions(id, version, original_file_name, mime_type, size_bytes, upload_status, verification_status, reviewed_by, reviewed_at, rejection_reason, voided_at, void_reason, created_at)",
      )
      .order("created_at", { ascending: false }),
    supabase.from("staff_profiles").select("id, full_name"),
  ]);

  const patients: NursePatient[] = (admissionRows ?? [])
    .map((row) => {
      const patient = firstRelated(
        row.patients as { full_name: string } | Array<{ full_name: string }>,
      );
      const bed = firstRelated(row.ward_beds as { label: string } | Array<{ label: string }>);
      if (!patient || !bed) return null;
      return {
        id: row.id,
        patient_id: row.patient_id,
        bed_number: bed.label,
        full_name: patient.full_name,
        allergies: row.allergies ?? [],
        language: row.language,
        admitting_diagnosis: row.admitting_diagnosis,
        clinically_cleared_at: row.clinically_cleared_at,
        discharge_ready_at: row.discharge_ready_at,
      };
    })
    .filter((item): item is NursePatient => item !== null)
    .sort((a, b) => a.bed_number.localeCompare(b.bed_number, undefined, { numeric: true }));

  const doseRows = [...(dueDoseRows ?? []), ...(recordedDoseRows ?? [])];

  const staffNameById = new Map<string, string>(
    (staffRows ?? []).map((profile) => [profile.id, profile.full_name]),
  );

  const clinicalNotesByPatient: Record<string, NurseClinicalNote[]> = Object.fromEntries(
    (admissionRows ?? []).map((row) => [
      row.id,
      (Array.isArray(row.clinical_notes) ? row.clinical_notes : []).map(
        ({ author_id, ...note }) => ({
          ...note,
          author_name: staffNameById.get(author_id) ?? "Staff",
        }),
      ),
    ]),
  );

  const bedByAdmissionId = new Map(patients.map((p) => [p.id, p.bed_number]));

  const questions: InboxQuestion[] = (questionRows ?? []).map((q) => {
    const admission = firstRelated(
      (q as { admissions?: unknown }).admissions as
        | { ward_beds: { label: string } | Array<{ label: string }> }
        | Array<{ ward_beds: { label: string } | Array<{ label: string }> }>
        | null,
    );
    const bed = admission
      ? firstRelated(admission.ward_beds as { label: string } | Array<{ label: string }>)
      : null;
    return {
      id: q.id,
      admission_id: q.admission_id,
      bed_number: bed?.label ?? bedByAdmissionId.get(q.admission_id) ?? "—",
      language: q.language,
      original_text: q.original_text,
      english_text: q.english_text,
      urgent: q.urgent,
      status: q.status,
      reply_en: q.reply_en,
      reply_translated: q.reply_translated,
      reply_back_translation: q.reply_back_translation,
      created_at: q.created_at,
      replied_at: q.replied_at,
    };
  });

  const doses: NurseDose[] = (doseRows ?? [])
    .map((row) => {
      const order = firstRelated(
        row.medication_orders as
          | {
              admission_id: string;
              drug_name: string;
              dose: string;
              route: string;
              food: string;
              status: string;
            }
          | Array<{
              admission_id: string;
              drug_name: string;
              dose: string;
              route: string;
              food: string;
              status: string;
            }>,
      );
      if (!order) return null;
      return {
        id: row.id,
        order_id: row.order_id,
        admission_id: order.admission_id,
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

  const activeDrugNamesByAdmission: Record<string, string[]> = {};
  for (const row of activeOrderRows ?? []) {
    const list = activeDrugNamesByAdmission[row.admission_id] ?? [];
    if (!list.includes(row.drug_name)) list.push(row.drug_name);
    activeDrugNamesByAdmission[row.admission_id] = list;
  }

  const documentsByAdmission: Record<string, PatientDocumentRow[]> = {};
  for (const row of documentRows ?? []) {
    const list = documentsByAdmission[row.admission_id] ?? [];
    list.push({
      id: row.id,
      admission_id: row.admission_id,
      category: row.category,
      label: row.label,
      created_at: row.created_at,
      patient_document_versions: Array.isArray(row.patient_document_versions)
        ? row.patient_document_versions
        : row.patient_document_versions
          ? [row.patient_document_versions]
          : [],
    });
    documentsByAdmission[row.admission_id] = list;
  }

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <NurseWorkspace
        patients={patients}
        doses={doses}
        clinicalNotesByPatient={clinicalNotesByPatient}
        questions={questions}
        activeDrugNamesByAdmission={activeDrugNamesByAdmission}
        documentsByAdmission={documentsByAdmission}
      />
    </StaffShell>
  );
}
