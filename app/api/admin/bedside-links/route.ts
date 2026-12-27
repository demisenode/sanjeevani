import { NextResponse } from "next/server";
import { requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import type { AdminBedsideLinkRow } from "@/lib/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_active_bedside_links");
  if (error) {
    return safeRpcErrorResponse(error, "Could not load active QR links.", "admin/bedside-links GET");
  }

  const links: AdminBedsideLinkRow[] = (data ?? []).map((row: Record<string, unknown>) => ({
    tokenHash: String(row.token_hash),
    bedLabel: String(row.bed_label),
    ward: String(row.ward),
    expiresAt: String(row.expires_at),
    createdAt: String(row.created_at),
  }));

  return NextResponse.json({ links }, { headers: NO_STORE });
}
