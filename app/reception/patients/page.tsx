import { ReceptionPatients, type ReceptionAdmission } from "@/components/reception/reception-patients";
import { firstRelated } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ReceptionPatientsPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: admissionRows }, { data: patientRows }, { data: bedRows }, { data: documentRows }] =
    await Promise.all([
      supabase
        .from("admissions")
        .select(
          "id, patient_id, bed_id, language, status, allergies, admitting_diagnosis, clinically_cleared_at, discharge_ready_at, withdraw_reason, discharged_at, cancelled_at, created_at, patients!inner(id, uhid, full_name, age, phone, attendant_name, attendant_phone), ward_beds!inner(label)",
        )
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("patients")
        .select("id, uhid, full_name, age, phone, attendant_name, attendant_phone")
        .order("full_name"),
      supabase.from("ward_beds").select("id, label").eq("active", true).order("label"),
      supabase
        .from("patient_documents")
        .select(
          "admission_id, category, patient_document_versions(id, upload_status, verification_status, voided_at)",
        ),
    ]);

  const readyCategoriesByAdmission: Record<string, string[]> = {};
  for (const doc of documentRows ?? []) {
    const versions = Array.isArray(doc.patient_document_versions)
      ? doc.patient_document_versions
      : doc.patient_document_versions
        ? [doc.patient_document_versions]
        : [];
    if (
      !versions.some(
        (version) =>
          (version.upload_status ?? "ready") === "ready" &&
          version.verification_status === "verified" &&
          !version.voided_at,
      )
    ) {
      continue;
    }
    const list = readyCategoriesByAdmission[doc.admission_id] ?? [];
    list.push(doc.category);
    readyCategoriesByAdmission[doc.admission_id] = list;
  }

  const admissions: ReceptionAdmission[] = (admissionRows ?? [])
    .map((row) => {
      const patient = firstRelated(
        row.patients as
          | {
              id: string;
              uhid: string;
              full_name: string;
              age: number;
              phone: string;
              attendant_name: string | null;
              attendant_phone: string | null;
            }
          | Array<{
              id: string;
              uhid: string;
              full_name: string;
              age: number;
              phone: string;
              attendant_name: string | null;
              attendant_phone: string | null;
            }>,
      );
      const bed = firstRelated(row.ward_beds as { label: string } | Array<{ label: string }>);
      if (!patient || !bed) return null;
      return {
        id: row.id,
        patient_id: row.patient_id,
        bed_id: row.bed_id,
        language: row.language,
        status: row.status,
        allergies: row.allergies ?? [],
        admitting_diagnosis: row.admitting_diagnosis,
        clinically_cleared_at: row.clinically_cleared_at,
        discharge_ready_at: row.discharge_ready_at,
        withdraw_reason: row.withdraw_reason,
        discharged_at: row.discharged_at,
        cancelled_at: row.cancelled_at,
        created_at: row.created_at,
        patient,
        bed_label: bed.label,
        readyCategories: readyCategoriesByAdmission[row.id] ?? [],
      };
    })
    .filter((item): item is ReceptionAdmission => item !== null);

  return (
    <ReceptionPatients
      admissions={admissions}
      patients={patientRows ?? []}
      beds={bedRows ?? []}
    />
  );
}
