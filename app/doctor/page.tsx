import { redirect } from "next/navigation";
import { DoctorWorkspace } from "@/components/doctor-workspace";
import { StaffShell } from "@/components/staff-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { roleHomePath } from "@/lib/auth";
import {
  BEDSIDE_BUCKET,
  DAY1_SMOKE_AUDIO_PATH,
  SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants";
import { isDemoMode } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

function getSevenDaysAgoIso(): string {
  return new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
}

export default async function DoctorPage({
  searchParams,
}: {
  searchParams: Promise<{ smoke?: string }>;
}) {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.role !== "doctor") redirect(roleHomePath(session.role));

  const showSmokeCheck = (await searchParams).smoke === "1";
  const supabase = await createSupabaseServerClient();
  const smokeAudioPromise = showSmokeCheck
    ? (async () => {
        try {
          const admin = createSupabaseAdminClient();
          const { data: signed } = await admin.storage
            .from(BEDSIDE_BUCKET)
            .createSignedUrl(DAY1_SMOKE_AUDIO_PATH, SIGNED_URL_TTL_SECONDS);
          return signed?.signedUrl ?? null;
        } catch {
          return null;
        }
      })()
    : Promise.resolve(null);

  const sevenDaysAgoIso = getSevenDaysAgoIso();
  const nowIso = new Date().toISOString();
  const admin = createSupabaseAdminClient();

  const [
    { data: patients },
    { data: orders },
    { data: guideRows },
    { data: activeLinkRows },
    smokeAudioUrl,
  ] = await Promise.all([
    supabase
      .from("patients")
      .select("id, bed_number, full_name, age, language, allergies, uhid")
      .eq("status", "admitted")
      .order("bed_number"),
    supabase
      .from("medication_orders")
      .select(
        "id, patient_id, drug_name, dose, route, times, food, days, status, collected_by_name, dispensed_at, created_at",
      )
      .or(`status.in.(prescribed,dispensed),created_at.gte.${sevenDaysAgoIso}`)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("bedside_instructions")
      .select("patient_id, language, status, approved_by")
      .in("status", ["stale", "approved"])
      .not("approved_by", "is", null),
    // Server-only metadata: strictly patient_id + expires_at (never token_hash).
    admin
      .from("bedside_links")
      .select("patient_id, expires_at")
      .is("revoked_at", null)
      .gt("expires_at", nowIso),
    smokeAudioPromise,
  ]);

  const activeLinks: Record<string, string> = {};
  for (const row of activeLinkRows ?? []) {
    const existing = activeLinks[row.patient_id];
    if (!existing || Date.parse(row.expires_at) > Date.parse(existing)) {
      activeLinks[row.patient_id] = row.expires_at;
    }
  }

  const approvedGuideKeys = new Set(
    (guideRows ?? [])
      .filter((guide) => guide.status === "approved")
      .map((guide) => `${guide.patient_id}:${guide.language}`),
  );
  const staleGuides = (guideRows ?? [])
    .filter(
      (guide) =>
        guide.status === "stale" &&
        !approvedGuideKeys.has(`${guide.patient_id}:${guide.language}`),
    )
    .map((guide) => ({ patient_id: guide.patient_id, language: guide.language }));

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <DoctorWorkspace
          patients={patients ?? []}
          orders={orders ?? []}
          staleGuides={staleGuides ?? []}
          activeLinks={activeLinks}
          demoMode={isDemoMode()}
        />

        {showSmokeCheck ? (
          <Card className="border-border">
            <CardHeader>
              <CardTitle className="text-lg">Hindi audio check (Day 1)</CardTitle>
              <CardDescription>
                Served from private bucket <code>{BEDSIDE_BUCKET}</code> via 10-minute signed URL.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {smokeAudioUrl ? (
                <div className="space-y-3 rounded-[14px] bg-primary-soft p-4">
                  <audio controls preload="metadata" src={smokeAudioUrl} className="w-full" />
                  <p className="text-xs text-muted-foreground">
                    Generated with Sarvam Bulbul TTS (hi-IN, pace 0.85) by{" "}
                    <code>scripts/smoke.ts</code>.
                  </p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No smoke audio uploaded yet. Run <code>npm run smoke</code> to generate and upload{" "}
                  <code>{DAY1_SMOKE_AUDIO_PATH}</code>.
                </p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </StaffShell>
  );
}
