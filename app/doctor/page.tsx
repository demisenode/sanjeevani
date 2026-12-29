import { redirect } from "next/navigation";
import { DoctorWorkspace, type DoctorPatient } from "@/components/doctor-workspace";
import type { PatientDocumentRow } from "@/components/patient-documents-panel";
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

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function DoctorPage({
  searchParams,
}: {
  searchParams: Promise<{ smoke?: string }>;
}) {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.mustResetPassword) redirect("/reset-password");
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
    { data: admissionRows },
    { data: orders },
    { data: guideRows },
    { data: activeLinkRows },
    { data: documentRows },
    smokeAudioUrl,
  ] = await Promise.all([
    supabase
      .from("admissions")
      .select(
        "id, patient_id, language, allergies, admitting_diagnosis, clinically_cleared_at, discharge_ready_at, withdraw_reason, patients!inner(id, full_name, age, uhid, phone), ward_beds!inner(label)",
      )
      .eq("status", "admitted")
      .order("created_at"),
    supabase
      .from("medication_orders")
      .select(
        "id, admission_id, drug_name, dose, route, times, food, days, status, collected_by_name, dispensed_at, created_at",
      )
      .or(`status.in.(prescribed,dispensed,completed),created_at.gte.${sevenDaysAgoIso}`)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("bedside_instructions")
      .select("admission_id, language, status, approved_by")
      .in("status", ["stale", "approved"])
      .not("approved_by", "is", null),
    // Server-only metadata: strictly admission_id + expires_at (never token_hash).
    admin
      .from("bedside_links")
      .select("admission_id, expires_at")
      .is("revoked_at", null)
      .gt("expires_at", nowIso),
    supabase
      .from("patient_documents")
      .select(
        "id, admission_id, category, label, created_at, patient_document_versions(id, version, original_file_name, mime_type, size_bytes, upload_status, verification_status, reviewed_by, reviewed_at, rejection_reason, voided_at, void_reason, created_at)",
      )
      .order("created_at", { ascending: false }),
    smokeAudioPromise,
  ]);

  const patients: DoctorPatient[] = (admissionRows ?? [])
    .map((row) => {
      const patient = firstRelated(
        row.patients as
          | { id: string; full_name: string; age: number; uhid: string; phone: string }
          | Array<{ id: string; full_name: string; age: number; uhid: string; phone: string }>,
      );
      const bed = firstRelated(
        row.ward_beds as { label: string } | Array<{ label: string }>,
      );
      if (!patient || !bed) return null;
      return {
        id: row.id,
        patient_id: row.patient_id,
        bed_number: bed.label,
        full_name: patient.full_name,
        age: patient.age,
        phone: patient.phone,
        language: row.language,
        allergies: row.allergies ?? [],
        admitting_diagnosis: row.admitting_diagnosis,
        uhid: patient.uhid,
        clinically_cleared_at: row.clinically_cleared_at,
        discharge_ready_at: row.discharge_ready_at,
        withdraw_reason: row.withdraw_reason,
      };
    })
    .filter((item): item is DoctorPatient => item !== null)
    .sort((a, b) => a.bed_number.localeCompare(b.bed_number, undefined, { numeric: true }));

  const activeLinks: Record<string, string> = {};
  for (const row of activeLinkRows ?? []) {
    const existing = activeLinks[row.admission_id];
    if (!existing || Date.parse(row.expires_at) > Date.parse(existing)) {
      activeLinks[row.admission_id] = row.expires_at;
    }
  }

  const approvedGuideKeys = new Set(
    (guideRows ?? [])
      .filter((guide) => guide.status === "approved")
      .map((guide) => `${guide.admission_id}:${guide.language}`),
  );
  const staleGuides = (guideRows ?? [])
    .filter(
      (guide) =>
        guide.status === "stale" &&
        !approvedGuideKeys.has(`${guide.admission_id}:${guide.language}`),
    )
    .map((guide) => ({ admission_id: guide.admission_id, language: guide.language }));

  const documentsByAdmission: Record<string, PatientDocumentRow[]> = {};
  for (const row of documentRows ?? []) {
    const list = documentsByAdmission[row.admission_id] ?? [];
    list.push({
      id: row.id,
      admission_id: row.admission_id,
      category: row.category,
      label: row.label,
      created_at: row.created_at,
      patient_document_versions: Array.isArray(row.patient_document_versions)
        ? row.patient_document_versions
        : row.patient_document_versions
          ? [row.patient_document_versions]
          : [],
    });
    documentsByAdmission[row.admission_id] = list;
  }

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="space-y-6">
        <DoctorWorkspace
          patients={patients}
          orders={orders ?? []}
          staleGuides={staleGuides}
          activeLinks={activeLinks}
          documentsByAdmission={documentsByAdmission}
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
