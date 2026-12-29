import { redirect } from "next/navigation";
import { DispensaryWorkspace, type DispensaryOrder } from "@/components/dispensary-workspace";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function DispensaryPage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.mustResetPassword) redirect("/reset-password");
  if (session.role !== "dispensary") redirect(roleHomePath(session.role));

  const supabase = await createSupabaseServerClient();
  const { data: rows } = await supabase
    .from("medication_orders")
    .select(
      "id, drug_name, dose, route, times, food, days, status, collected_by_name, dispensed_at, created_at, admissions!inner(status, allergies, patients!inner(uhid), ward_beds!inner(label))",
    )
    .eq("admissions.status", "admitted")
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: false });

  const orders: DispensaryOrder[] = (rows ?? []).map((row) => {
    const admission = Array.isArray(row.admissions) ? row.admissions[0] : row.admissions;
    const patient = admission
      ? Array.isArray(admission.patients)
        ? admission.patients[0]
        : admission.patients
      : null;
    const bed = admission
      ? Array.isArray(admission.ward_beds)
        ? admission.ward_beds[0]
        : admission.ward_beds
      : null;
    return {
      id: row.id,
      drug_name: row.drug_name,
      dose: row.dose,
      route: row.route,
      times: row.times,
      food: row.food,
      days: row.days,
      status: row.status,
      collected_by_name: row.collected_by_name,
      dispensed_at: row.dispensed_at,
      created_at: row.created_at,
      bed_number: bed?.label ?? "—",
      uhid: patient?.uhid ?? "—",
      allergies: admission?.allergies ?? [],
    };
  });

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <DispensaryWorkspace orders={orders} />
    </StaffShell>
  );
}
