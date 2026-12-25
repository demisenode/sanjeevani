import { redirect } from "next/navigation";
import { StaffShell } from "@/components/staff-shell";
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
        <div>
          <h1 className="text-2xl font-semibold">Doctor Workspace</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Admitted beds ready for medication orders and bedside instructions.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Hindi Audio Check (Day 1)</CardTitle>
            <CardDescription>
              Served from private bucket <code>{BEDSIDE_BUCKET}</code> via 10-minute signed URL.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {smokeAudioUrl ? (
              <div className="space-y-2">
                <audio controls preload="metadata" src={smokeAudioUrl} className="w-full" />
                <p className="text-xs text-[#4A6467]">
                  Generated with Sarvam Bulbul TTS (hi-IN, pace 0.85) by <code>scripts/smoke.ts</code>.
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

        <Card>
          <CardHeader>
            <CardTitle>Ward Beds</CardTitle>
            <CardDescription>
              Invented demo patients. Voice order entry and safety gate arrive on Day 2–3.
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
                      <Badge variant="neutral">
                        {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm font-medium">{patient.full_name}</p>
                    <p className="text-xs text-[#4A6467]">
                      Age {patient.age} · {patient.uhid}
                    </p>
                    {patient.allergies?.length > 0 ? (
                      <div className="mt-3">
                        <Badge variant="overdue">Allergy: {patient.allergies.join(", ")}</Badge>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#4A6467]">
                No patients found. Run <code>npm run seed</code> to add demo beds.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </StaffShell>
  );
}
