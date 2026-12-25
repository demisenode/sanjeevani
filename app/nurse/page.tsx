import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function NursePage() {
  const session = await getStaffSession();
  if (!session || session.role !== "nurse") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: patients } = await supabase
    .from("patients")
    .select("id, bed_number, full_name, allergies, language")
    .eq("status", "admitted")
    .order("bed_number");

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Nurse station</h1>
            <p className="mt-1 text-sm text-[#4A6467]">
              Priority bed list for dose recording, handoff notes, and family escalations.
            </p>
          </div>
          <Badge variant="given" className="px-3 py-1.5">
            {patients?.length ?? 0} active beds
          </Badge>
        </div>

        <Card className="border-[#DCE5E4]">
          <CardHeader>
            <CardTitle className="text-lg">Needs you first</CardTitle>
            <CardDescription>
              Urgent escalation banner, confirm-patient checkbox gate, and Realtime updates arrive
              in the next slice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {patients && patients.length > 0 ? (
              <ul className="space-y-3">
                {patients.map((patient) => {
                  const hasAllergy = (patient.allergies?.length ?? 0) > 0;
                  return (
                    <li
                      key={patient.id}
                      className="flex items-center gap-4 rounded-xl border border-[#DCE5E4] bg-white p-4"
                    >
                      <div
                        className={
                          hasAllergy
                            ? "flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-[#FEE2E2] text-[#991B1B]"
                            : "flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-[#DCFCE7] text-[#166534]"
                        }
                      >
                        <span className="text-2xl font-bold leading-none">
                          {patient.bed_number}
                        </span>
                        <span className="mt-1 text-xs font-semibold">
                          {hasAllergy ? "Allergy" : "Monitoring"}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-bold text-[#102A2E]">{patient.full_name}</p>
                        <p className="text-sm text-[#4A6467]">
                          Preferred language: {patient.language}
                        </p>
                        {hasAllergy ? (
                          <div className="mt-2">
                            <Badge variant="overdue">
                              Allergy: {patient.allergies.join(", ")}
                            </Badge>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
                <AlertTitle>No admitted beds found</AlertTitle>
                <AlertDescription>Signed in as nurse role.</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
