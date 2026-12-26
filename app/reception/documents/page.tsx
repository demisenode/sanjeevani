import {
  ReceptionDocuments,
  type ReceptionDocument,
  type ReceptionUploadAdmission,
} from "@/components/reception/reception-documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function ReceptionDocumentsPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: admissionRows }, { data: versionRows }, { data: staffRows }] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "id, status, created_at, patients!inner(full_name, uhid), ward_beds!inner(label)",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("patient_document_versions")
      .select(
        "id, document_id, version, original_file_name, mime_type, size_bytes, upload_status, verification_status, uploaded_by, uploaded_at, reviewed_by, reviewed_at, rejection_reason, voided_at, void_reason, created_at, patient_documents!inner(id, admission_id, category, label, admissions!inner(status, patients!inner(full_name, uhid), ward_beds!inner(label)))",
      )
      .eq("upload_status", "ready")
      .order("created_at", { ascending: false }),
    supabase.from("staff_profiles").select("id, full_name"),
  ]);

  const staffNameById = new Map<string, string>(
    (staffRows ?? []).map((staff) => [staff.id, staff.full_name]),
  );

  const allAdmissions: ReceptionUploadAdmission[] = (admissionRows ?? [])
    .map((row) => {
      const patient = firstRelated(row.patients as { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>);
      const bed = firstRelated(row.ward_beds as { label: string } | Array<{ label: string }>);
      if (!patient || !bed) return null;
      return {
        id: row.id,
        label: `Bed ${bed.label} · ${patient.full_name} · ${patient.uhid} (${row.status})`,
        status: row.status,
      };
    })
    .filter((item): item is ReceptionUploadAdmission => item !== null);
  const uploadableAdmissions = allAdmissions.filter(
    (admission) => admission.status === "admitted" || admission.status === "discharged",
  );

  const documentsById = new Map<string, ReceptionDocument>();
  for (const version of versionRows ?? []) {
    const document = firstRelated(
      version.patient_documents as
        | {
            id: string;
            admission_id: string;
            category: string;
            label: string;
            admissions:
              | {
                  status: string;
                  patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
                  ward_beds: { label: string } | Array<{ label: string }>;
                }
              | Array<{
                  status: string;
                  patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
                  ward_beds: { label: string } | Array<{ label: string }>;
                }>;
          }
        | Array<{
            id: string;
            admission_id: string;
            category: string;
            label: string;
            admissions:
              | {
                  status: string;
                  patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
                  ward_beds: { label: string } | Array<{ label: string }>;
                }
              | Array<{
                  status: string;
                  patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
                  ward_beds: { label: string } | Array<{ label: string }>;
                }>;
          }>,
    );
    if (!document) continue;
    const admission = firstRelated(document.admissions);
    if (!admission) continue;
    const patient = firstRelated(admission.patients);
    const bed = firstRelated(admission.ward_beds);
    if (!patient || !bed) continue;

    const existing = documentsById.get(document.id);
    const versionRow = {
      id: version.id,
      version: version.version,
      original_file_name: version.original_file_name,
      mime_type: version.mime_type,
      size_bytes: version.size_bytes,
      verification_status: version.verification_status,
      uploaded_by_name: staffNameById.get(version.uploaded_by) ?? "Staff",
      uploaded_at: version.uploaded_at,
      reviewed_by_name: version.reviewed_by
        ? (staffNameById.get(version.reviewed_by) ?? "Staff")
        : null,
      reviewed_at: version.reviewed_at,
      rejection_reason: version.rejection_reason,
      voided_at: version.voided_at,
      void_reason: version.void_reason,
      created_at: version.created_at,
    };
    if (existing) {
      existing.versions.push(versionRow);
    } else {
      documentsById.set(document.id, {
        id: document.id,
        admission_id: document.admission_id,
        admission_status: admission.status,
        patient_name: patient.full_name,
        patient_uhid: patient.uhid,
        bed_label: bed.label,
        category: document.category,
        label: document.label,
        created_at: version.created_at,
        versions: [versionRow],
      });
    }
  }

  return (
    <ReceptionDocuments
      documents={Array.from(documentsById.values())}
      uploadableAdmissions={uploadableAdmissions}
      allAdmissions={allAdmissions}
    />
  );
}
