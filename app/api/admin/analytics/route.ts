import { NextResponse } from "next/server";
import { requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const rawDays = Number(url.searchParams.get("days") ?? "7");
  const days = Number.isFinite(rawDays) ? Math.min(Math.max(Math.trunc(rawDays), 1), 90) : 7;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_get_analytics", { p_days: days });
  if (error) {
    return safeRpcErrorResponse(error, "Could not load analytics.", "admin/analytics GET");
  }

  return NextResponse.json({ analytics: data }, { headers: NO_STORE });
}
