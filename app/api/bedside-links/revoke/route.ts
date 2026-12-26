import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { revokeBedsideLinkSchema } from "@/lib/bedside";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can revoke bedside QR links.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, revokeBedsideLinkSchema);
  if (parsed.error) return parsed.error;

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("bedside_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("admission_id", parsed.data.admissionId)
    .is("revoked_at", null);

  if (error) {
    console.error("[api/bedside-links/revoke] update failed:", error);
    return NextResponse.json(
      { error: "Failed to revoke bedside link." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
