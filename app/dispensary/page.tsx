import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function DispensaryPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "dispensary") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: pendingOrders } = await supabase
    .from("medication_orders")
    .select("id, drug_name, dose, route, times, days, status, patients(bed_number, uhid)")
    .eq("status", "prescribed")
    .order("created_at", { ascending: false });

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">Dispensary Queue</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Pending medication orders waiting for collector verification.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Pending Orders</CardTitle>
            <CardDescription>
              Search and mark-dispensed controls arrive on Day 2.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {pendingOrders && pendingOrders.length > 0 ? (
              <ul className="space-y-3">
                {pendingOrders.map((order) => (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE5E4] bg-[#F7F9F8] p-4"
                  >
                    <div>
                      <p className="font-semibold">
                        {order.drug_name} {order.dose}
                      </p>
                      <p className="text-sm text-[#4A6467]">
                        {order.route} · {order.times.join(", ")} · {order.days} day(s)
                      </p>
                    </div>
                    <Badge variant="prescribed">Prescribed</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[#4A6467]">
                Queue is empty. Signed in as dispensary role.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
