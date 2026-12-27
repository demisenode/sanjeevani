import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { revokeBedsideLinkSchema } from "@/lib/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, revokeBedsideLinkSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_revoke_bedside_link", {
    p_token_hash: parsed.data.tokenHash,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return safeRpcErrorResponse(error, "Could not revoke bedside link.", "admin/bedside-links/revoke POST");
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
