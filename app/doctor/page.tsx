import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BEDSIDE_BUCKET,
  DAY1_SMOKE_AUDIO_PATH,
  LANGUAGE_LABELS,
  SIGNED_URL_TTL_SECONDS,
  type SupportedLanguage,
} from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export default async function DoctorPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "doctor") redirect("/login");

  const supabase = await createSupabaseServerClient();
  const { data: patients } = await supabase
    .from("patients")
    .select("id, bed_number, full_name, age, language, allergies, uhid")
    .eq("status", "admitted")
    .order("bed_number");

  let smokeAudioUrl: string | null = null;
  try {
    const admin = createSupabaseAdminClient();
    const { data: signed } = await admin.storage
      .from(BEDSIDE_BUCKET)
      .createSignedUrl(DAY1_SMOKE_AUDIO_PATH, SIGNED_URL_TTL_SECONDS);
    smokeAudioUrl = signed?.signedUrl ?? null;
  } catch {
    smokeAudioUrl = null;
  }

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Doctor ward view</h1>
            <p className="mt-1 text-sm text-[#4A6467]">
              Select a bed, confirm medication fields, and approve bedside instructions.
            </p>
          </div>
          <Badge variant="neutral" className="px-3 py-1.5">
            {patients?.length ?? 0} admitted beds
          </Badge>
        </div>

        <Card className="border-[#DCE5E4]">
          <CardHeader>
            <CardTitle className="text-lg">1. Assigned beds</CardTitle>
            <CardDescription>
              Invented demo patients. Voice order capture and safety gate connect in the next slice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {patients && patients.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {patients.map((patient) => {
                  const hasAllergy = (patient.allergies?.length ?? 0) > 0;
                  return (
                    <div
                      key={patient.id}
                      className="flex min-h-[112px] flex-col justify-between rounded-xl border border-[#DCE5E4] bg-white p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-lg font-bold text-[#102A2E]">
                            Bed {patient.bed_number}
                          </p>
                          <p className="text-sm font-medium text-[#102A2E]">
                            {patient.full_name}
                          </p>
                        </div>
                        <Badge variant="neutral">
                          {LANGUAGE_LABELS[patient.language as SupportedLanguage] ??
                            patient.language}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs text-[#4A6467]">
                          Age {patient.age}, {patient.uhid}
                        </span>
                        {hasAllergy ? (
                          <Badge variant="overdue">
                            Allergy: {patient.allergies.join(", ")}
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
                <AlertTitle>No beds found</AlertTitle>
                <AlertDescription>
                  Run <code>npm run seed</code> to add demo admitted patients.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card className="border-[#DCE5E4]">
          <CardHeader>
            <CardTitle className="text-lg">2. Hindi audio verification</CardTitle>
            <CardDescription>
              Served from private bucket <code>{BEDSIDE_BUCKET}</code> via 10-minute signed URL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {smokeAudioUrl ? (
              <div className="space-y-3 rounded-xl bg-[#E6F2F2] p-4">
                <audio controls preload="metadata" src={smokeAudioUrl} className="w-full" />
                <p className="text-xs text-[#4A6467]">
                  Generated with Sarvam Bulbul TTS (hi-IN, pace 0.85) by{" "}
                  <code>scripts/smoke.ts</code>.
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#4A6467]">
                No smoke audio uploaded yet. Run <code>npm run smoke</code> to generate and upload{" "}
                <code>{DAY1_SMOKE_AUDIO_PATH}</code>.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
