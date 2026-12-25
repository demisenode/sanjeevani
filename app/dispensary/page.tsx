import { redirect } from "next/navigation";
import { DispensaryWorkspace, type DispensaryOrder } from "@/components/dispensary-workspace";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function DispensaryPage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.role !== "dispensary") redirect(roleHomePath(session.role));

  const supabase = await createSupabaseServerClient();
  const { data: rows } = await supabase
    .from("medication_orders")
    .select(
      "id, drug_name, dose, route, times, food, days, status, collected_by_name, dispensed_at, created_at, patients(bed_number, uhid, allergies)",
    )
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: false });

  const orders: DispensaryOrder[] = (rows ?? []).map((row) => {
    const patient = Array.isArray(row.patients) ? row.patients[0] : row.patients;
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
      bed_number: patient?.bed_number ?? "—",
      uhid: patient?.uhid ?? "—",
      allergies: patient?.allergies ?? [],
    };
  });

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <DispensaryWorkspace orders={orders} />
    </StaffShell>
  );
}
