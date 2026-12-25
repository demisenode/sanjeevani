import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session || session.role !== "nurse") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: patients } = await supabase
    .from("patients")
    .select("id, bed_number, full_name, allergies")
    .eq("status", "admitted")
    .order("bed_number");

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">Nurse Station</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Ward beds ready for dose recording, handoff notes, and family questions.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Ward Grid</CardTitle>
            <CardDescription>
              Due dose actions, Realtime updates, and questions inbox arrive on Day 2–4.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {patients && patients.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {patients.map((patient) => (
                  <div
                    key={patient.id}
                    className="rounded-xl border border-[#DCE5E4] bg-[#F7F9F8] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold">Bed {patient.bed_number}</span>
                      <Badge variant="given">Monitoring</Badge>
                    </div>
                    <p className="mt-2 text-sm">{patient.full_name}</p>
                    {patient.allergies?.length > 0 ? (
                      <div className="mt-2">
                        <Badge variant="overdue">Allergy: {patient.allergies.join(", ")}</Badge>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#4A6467]">
                No admitted beds found. Signed in as nurse role.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
