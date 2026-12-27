import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { updateStaffSchema } from "@/lib/admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const idParsed = parseUuidParam(rawId, "staff ID");
  if (idParsed.error) return idParsed.error;

  const bodyParsed = await parseJsonBody(request, updateStaffSchema);
  if (bodyParsed.error) return bodyParsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("staff_profiles")
    .select("id, full_name, role, staff_code, department, is_active, must_reset_password")
    .eq("id", idParsed.id)
    .maybeSingle();

  if (currentError || !current) {
    return NextResponse.json(
      { error: "Staff member not found." },
      { status: 404, headers: NO_STORE },
    );
  }

  const nextRole = bodyParsed.data.role ?? current.role;
  const nextName = bodyParsed.data.fullName ?? current.full_name;
  const nextCode = bodyParsed.data.staffCode !== undefined ? bodyParsed.data.staffCode : current.staff_code;
  const nextDept = bodyParsed.data.department !== undefined ? bodyParsed.data.department : current.department;

  if (idParsed.id === auth.session.userId && nextRole !== "admin") {
    return NextResponse.json(
      { error: "You cannot demote your own admin account." },
      { status: 400, headers: NO_STORE },
    );
  }

  const { data: updated, error: rpcError } = await supabase.rpc("admin_upsert_staff_profile", {
    p_id: idParsed.id,
    p_full_name: nextName,
    p_role: nextRole,
    p_staff_code: nextCode ?? null,
    p_department: nextDept ?? null,
    p_is_active: Boolean(current.is_active),
    p_must_reset_password: Boolean(current.must_reset_password),
    p_action: "staff.updated",
    p_reason: null,
  });

  if (rpcError) {
    return safeRpcErrorResponse(rpcError, "Could not update staff member.", "admin/staff PATCH");
  }

  if (nextRole !== current.role) {
    const adminClient = createSupabaseAdminClient();
    const { data: existingAuth, error: getUserError } = await adminClient.auth.admin.getUserById(idParsed.id);
    if (getUserError || !existingAuth?.user) {
      console.error("[admin/staff PATCH] getUserById failed after DB update:", getUserError?.message);
      return NextResponse.json(
        { error: "Profile updated, but auth role metadata could not be read. Retry role sync." },
        { status: 502, headers: NO_STORE },
      );
    }
    const { error: authErr } = await adminClient.auth.admin.updateUserById(idParsed.id, {
      app_metadata: { ...(existingAuth.user.app_metadata ?? {}), role: nextRole },
    });
    if (authErr) {
      console.error("[admin/staff PATCH] updateUserById failed after DB update:", authErr.message);
      return NextResponse.json(
        { error: "Profile updated, but auth role metadata sync failed. Retry role sync." },
        { status: 502, headers: NO_STORE },
      );
    }
  }

  return NextResponse.json({ staff: updated?.[0] ?? null }, { headers: NO_STORE });
}
