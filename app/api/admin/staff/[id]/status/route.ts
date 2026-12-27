import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { staffStatusSchema } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const idParsed = parseUuidParam(rawId, "staff ID");
  if (idParsed.error) return idParsed.error;

  const bodyParsed = await parseJsonBody(request, staffStatusSchema);
  if (bodyParsed.error) return bodyParsed.error;

  if (idParsed.id === auth.session.userId && !bodyParsed.data.active) {
    return NextResponse.json(
      { error: "You cannot deactivate your own admin account." },
      { status: 400, headers: NO_STORE },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("staff_profiles")
    .select("id, full_name, role, staff_code, department, must_reset_password")
    .eq("id", idParsed.id)
    .maybeSingle();

  if (currentError || !current) {
    return NextResponse.json(
      { error: "Staff member not found." },
      { status: 404, headers: NO_STORE },
    );
  }

  // Update DB first so the last-active-admin trigger blocks unsafe deactivations before banning Auth.
  const { data: updated, error: rpcError } = await supabase.rpc("admin_upsert_staff_profile", {
    p_id: idParsed.id,
    p_full_name: current.full_name,
    p_role: current.role,
    p_staff_code: current.staff_code ?? null,
    p_department: current.department ?? null,
    p_is_active: bodyParsed.data.active,
    p_must_reset_password: Boolean(current.must_reset_password),
    p_action: bodyParsed.data.active ? "staff.reactivated" : "staff.deactivated",
    p_reason: bodyParsed.data.reason,
  });

  if (rpcError) {
    return safeRpcErrorResponse(
      rpcError,
      "Could not update staff status.",
      "admin/staff/status POST",
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { error: banError } = await adminClient.auth.admin.updateUserById(idParsed.id, {
    ban_duration: bodyParsed.data.active ? "none" : "876000h",
  });
  if (banError) {
    console.error("[admin/staff/status] auth ban update failed:", banError.message);
    return NextResponse.json(
      { error: "Account status updated in DB, but auth ban state failed to sync. Retry." },
      { status: 502, headers: NO_STORE },
    );
  }

  return NextResponse.json({ staff: updated?.[0] ?? null }, { headers: NO_STORE });
}
