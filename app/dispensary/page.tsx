import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function DispensaryPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "dispensary") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: pendingOrders } = await supabase
    .from("medication_orders")
    .select("id, drug_name, dose, route, times, days, status, patients(bed_number, uhid, allergies)")
    .eq("status", "prescribed")
    .order("created_at", { ascending: false });

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dispensary counter</h1>
            <p className="mt-1 text-sm text-[#4A6467]">
              Pending prescriptions awaiting collector verification and handover.
            </p>
          </div>
          <Badge variant="prescribed" className="px-3 py-1.5">
            {pendingOrders?.length ?? 0} waiting
          </Badge>
        </div>

        <Card className="border-[#DCE5E4]">
          <CardHeader>
            <CardTitle className="text-lg">Pending orders</CardTitle>
            <CardDescription>
              Collector input and mark-dispensed controls arrive with the Day 2 API slice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {pendingOrders && pendingOrders.length > 0 ? (
              <ul className="space-y-3">
                {pendingOrders.map((order) => {
                  const patient = Array.isArray(order.patients)
                    ? order.patients[0]
                    : order.patients;
                  const bed = patient?.bed_number ?? "—";
                  const allergies = patient?.allergies ?? [];
                  return (
                    <li
                      key={order.id}
                      className="flex flex-wrap items-center gap-4 rounded-xl border border-[#DCE5E4] bg-white p-4"
                    >
                      <div className="flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
                        <span className="text-2xl font-bold leading-none">{bed}</span>
                        <span className="mt-1 text-xs font-semibold">Prescribed</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-bold text-[#102A2E]">
                          {order.drug_name} {order.dose}
                        </p>
                        <p className="text-sm font-semibold text-[#102A2E]">
                          Hand over {order.days * order.times.length} dose(s)
                        </p>
                        <p className="text-sm text-[#4A6467]">
                          {order.route}, {order.times.join(", ")}, {order.days} day(s)
                          {patient?.uhid ? ` — UHID ${patient.uhid}` : ""}
                        </p>
                        {allergies.length > 0 ? (
                          <div className="mt-2">
                            <Badge variant="overdue">Allergy: {allergies.join(", ")}</Badge>
                          </div>
                        ) : null}
                      </div>
                      <Badge variant="prescribed">Prescribed</Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
                <AlertTitle>Queue is empty</AlertTitle>
                <AlertDescription>
                  No prescribed orders waiting for handover right now.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
