import { NextResponse } from "next/server";
import { requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import type { AdminAuditRow } from "@/lib/admin";
import type { UserRole } from "@/lib/constants";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const sourceParam = url.searchParams.get("source") ?? "all";
  const source = sourceParam === "admin" || sourceParam === "reception" ? sourceParam : "all";
  const action = url.searchParams.get("action")?.trim() || null;
  const actor = url.searchParams.get("actor")?.trim() || null;
  const limitRaw = Number(url.searchParams.get("limit") ?? "50");
  const offsetRaw = Number(url.searchParams.get("offset") ?? "0");
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 100) : 50;
  const offset = Number.isFinite(offsetRaw) ? Math.max(Math.trunc(offsetRaw), 0) : 0;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_audit_timeline", {
    p_source: source,
    p_action: action,
    p_actor: actor,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    return safeRpcErrorResponse(error, "Could not load audit log.", "admin/audit GET");
  }

  const events: AdminAuditRow[] = (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    source: row.source === "reception" ? "reception" : "admin",
    actorId: String(row.actor_id),
    actorName: row.actor_name ? String(row.actor_name) : null,
    actorRole: (row.actor_role as UserRole | null) ?? null,
    actorStaffCode: row.actor_staff_code ? String(row.actor_staff_code) : null,
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: row.target_id ? String(row.target_id) : null,
    reason: row.reason ? String(row.reason) : null,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at),
  }));

  return NextResponse.json({ events }, { headers: NO_STORE });
}
