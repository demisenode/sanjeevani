import { splitApprovedLines } from "@/lib/bedside";
import {
  BEDSIDE_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  type SupportedLanguage,
} from "@/lib/constants";
import { canFamilyViewInstruction } from "@/lib/safety-gate";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface FamilyApprovedGuide {
  language: SupportedLanguage;
  lines: string[];
  audioUrl: string | null;
  approvedAt: string | null;
}

/**
 * Loads the latest doctor-approved, safety-checked guide per language for a patient.
 * Used by the bedside page and by the polling endpoint so revoked guides disappear live.
 * Never selects diagnosis, full name, or UHID.
 */
export async function loadFamilyGuides(patientId: string): Promise<FamilyApprovedGuide[]> {
  const admin = createSupabaseAdminClient();
  const { data: instructionRows } = await admin
    .from("bedside_instructions")
    .select("language, translated, audio_path, status, approved_by, approved_at, checks")
    .eq("patient_id", patientId)
    .eq("status", "approved")
    .not("approved_by", "is", null)
    .order("approved_at", { ascending: false });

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

  return guides;
}
