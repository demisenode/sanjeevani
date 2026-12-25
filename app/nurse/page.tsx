import { redirect } from "next/navigation";
import { NurseWorkspace, type NurseDose } from "@/components/nurse-workspace";
import { StaffShell } from "@/components/staff-shell";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session || session.role !== "nurse") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const [{ data: patients }, { data: doseRows }] = await Promise.all([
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
  ]);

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
      <NurseWorkspace patients={patients ?? []} doses={doses} />
    </StaffShell>
  );
}
