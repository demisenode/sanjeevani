import { PrototypeBanner } from "@/components/prototype-banner";
import {
  FamilyBedsideView,
  type FamilyApprovedGuide,
} from "@/components/family-bedside-view";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  hashBedsideToken,
  isBedsideLinkActive,
  splitApprovedLines,
} from "@/lib/bedside";
import {
  APP_NAME,
  BEDSIDE_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  type SupportedLanguage,
} from "@/lib/constants";
import { canFamilyViewInstruction } from "@/lib/safety-gate";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function FamilyBedsidePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  if (!token || token.length < 16) {
    return (
      <div className="flex min-h-screen flex-col bg-[#EEF2F6]">
        <PrototypeBanner />
        <main className="mx-auto flex w-full max-w-md flex-1 items-center p-4">
          <Card className="w-full border-[#CBD5E1]">
            <CardHeader>
              <CardTitle>{APP_NAME} Bedside Guide</CardTitle>
              <CardDescription>This bedside link is not valid.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-base text-[#475569]">
                Please scan the latest QR code at the bedside or ask the ward nurse.
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const tokenHash = hashBedsideToken(token);
  const admin = createSupabaseAdminClient();

  const { data: link } = await admin
    .from("bedside_links")
    .select("patient_id, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!link || !isBedsideLinkActive(link)) {
    return (
      <div className="flex min-h-screen flex-col bg-[#EEF2F6]">
        <PrototypeBanner />
        <main className="mx-auto flex w-full max-w-md flex-1 items-center p-4">
          <Card className="w-full border-[#CBD5E1]">
            <CardHeader>
              <CardTitle>{APP_NAME} Bedside Guide</CardTitle>
              <CardDescription>This link has expired or been revoked.</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-base text-[#475569]">
                Please ask the ward nurse for an updated QR code.
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  // Strictly fetch bed_number ONLY — never diagnosis, full name, or UHID.
  const [{ data: patient }, { data: instructionRows }] = await Promise.all([
    admin.from("patients").select("bed_number").eq("id", link.patient_id).single(),
    admin
      .from("bedside_instructions")
      .select("language, translated, audio_path, status, approved_by, approved_at, checks")
      .eq("patient_id", link.patient_id)
      .eq("status", "approved")
      .not("approved_by", "is", null)
      .order("approved_at", { ascending: false }),
  ]);

  // Keep only the latest approved, safety-checked instruction per language.
  const seenLangs = new Set<string>();
  const guides: FamilyApprovedGuide[] = [];

  for (const row of instructionRows ?? []) {
    if (seenLangs.has(row.language)) continue;
    const checksOk = (row.checks as { ok?: unknown } | null)?.ok === true;
    if (
      !canFamilyViewInstruction({
        status: row.status,
        approvedBy: row.approved_by,
        checksOk,
      })
    ) {
      continue;
    }
    seenLangs.add(row.language);
    let audioUrl: string | null = null;
    if (row.audio_path) {
      const { data: signed } = await admin.storage
        .from(BEDSIDE_BUCKET)
        .createSignedUrl(row.audio_path, SIGNED_URL_TTL_SECONDS);
      audioUrl = signed?.signedUrl ?? null;
    }
    guides.push({
      language: row.language as SupportedLanguage,
      lines: splitApprovedLines(row.translated),
      audioUrl,
      approvedAt: row.approved_at,
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#EEF2F6]">
      <PrototypeBanner />
      <FamilyBedsideView
        token={token}
        bedNumber={patient?.bed_number ?? "—"}
        guides={guides}
      />
    </div>
  );
}
