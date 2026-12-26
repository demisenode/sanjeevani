import {
  ReceptionQueries,
  type QueryAdmissionOption,
  type ReceptionQueryRow,
} from "@/components/reception/reception-queries";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function ReceptionQueriesPage() {
  const supabase = await createSupabaseServerClient();
  const [{ data: queryRows }, { data: admissionRows }, { data: staffRows }] = await Promise.all([
    supabase
      .from("reception_queries")
      .select(
        "id, admission_id, category, note, caller_name, caller_phone, assignee_id, status, outcome_note, created_by, created_at, updated_at, resolved_by, resolved_at, referred_by, referred_at, admissions(id, status, patients(full_name, uhid), ward_beds(label))",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("admissions")
      .select(
        "id, status, created_at, patients!inner(full_name, uhid), ward_beds!inner(label)",
      )
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("staff_profiles").select("id, full_name, role"),
  ]);

  const staffNameById = new Map<string, string>(
    (staffRows ?? []).map((staff) => [staff.id, staff.full_name]),
  );
  const receptionists = (staffRows ?? [])
    .filter((staff) => staff.role === "receptionist")
    .map((staff) => ({ id: staff.id, full_name: staff.full_name }));

  const admissions: QueryAdmissionOption[] = (admissionRows ?? [])
    .map((row) => {
      const patient = firstRelated(
        row.patients as { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>,
      );
      const bed = firstRelated(row.ward_beds as { label: string } | Array<{ label: string }>);
      if (!patient || !bed) return null;
      return {
        id: row.id,
        label: `Bed ${bed.label} · ${patient.full_name} · ${patient.uhid} (${row.status})`,
      };
    })
    .filter((item): item is QueryAdmissionOption => item !== null);

  const queries: ReceptionQueryRow[] = (queryRows ?? []).map((row) => {
    const admission = firstRelated(
      row.admissions as
        | {
            id: string;
            status: string;
            patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
            ward_beds: { label: string } | Array<{ label: string }>;
          }
        | Array<{
            id: string;
            status: string;
            patients: { full_name: string; uhid: string } | Array<{ full_name: string; uhid: string }>;
            ward_beds: { label: string } | Array<{ label: string }>;
          }>,
    );
    let admissionLabel: string | null = null;
    if (admission) {
      const patient = firstRelated(admission.patients);
      const bed = firstRelated(admission.ward_beds);
      if (patient && bed) {
        admissionLabel = `Bed ${bed.label} · ${patient.full_name} · ${patient.uhid} (${admission.status})`;
      }
    }
    return {
      id: row.id,
      admission_id: row.admission_id,
      admission_label: admissionLabel,
      category: row.category,
      note: row.note,
      caller_name: row.caller_name,
      caller_phone: row.caller_phone,
      assignee_id: row.assignee_id,
      assignee_name: row.assignee_id ? (staffNameById.get(row.assignee_id) ?? "Staff") : null,
      status: row.status,
      outcome_note: row.outcome_note,
      created_by_name: staffNameById.get(row.created_by) ?? "Staff",
      created_at: row.created_at,
      updated_at: row.updated_at,
      resolved_by_name: row.resolved_by ? (staffNameById.get(row.resolved_by) ?? "Staff") : null,
      resolved_at: row.resolved_at,
      referred_by_name: row.referred_by ? (staffNameById.get(row.referred_by) ?? "Staff") : null,
      referred_at: row.referred_at,
    };
  });

  return (
    <ReceptionQueries
      queries={queries}
      admissions={admissions}
      receptionists={receptionists}
    />
  );
}
