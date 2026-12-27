import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { resetStaffPasswordSchema } from "@/lib/admin";
import { generateTemporaryPassword } from "@/lib/admin-password";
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

  const bodyParsed = await parseJsonBody(request, resetStaffPasswordSchema);
  if (bodyParsed.error) return bodyParsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("staff_profiles")
    .select("id, full_name, role, staff_code, department, is_active")
    .eq("id", idParsed.id)
    .maybeSingle();

  if (currentError || !current) {
    return NextResponse.json(
      { error: "Staff member not found." },
      { status: 404, headers: NO_STORE },
    );
  }

  const temporaryPassword = generateTemporaryPassword(16);
  const { error: rpcError } = await supabase.rpc("admin_upsert_staff_profile", {
    p_id: idParsed.id,
    p_full_name: current.full_name,
    p_role: current.role,
    p_staff_code: current.staff_code ?? null,
    p_department: current.department ?? null,
    p_is_active: Boolean(current.is_active),
    p_must_reset_password: true,
    p_action: "staff.password_reset",
    p_reason: bodyParsed.data.reason,
  });

  if (rpcError) {
    return safeRpcErrorResponse(
      rpcError,
      "Could not flag account for password reset.",
      "admin/staff/reset-password POST",
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { error: authErr } = await adminClient.auth.admin.updateUserById(idParsed.id, {
    password: temporaryPassword,
  });

  if (authErr) {
    console.error("[admin/staff/reset-password] auth updateUserById failed:", authErr.message);
    return NextResponse.json(
      { error: "Account flagged for reset, but password rotation failed. Retry." },
      { status: 502, headers: NO_STORE },
    );
  }

  return NextResponse.json({ temporaryPassword }, { headers: NO_STORE });
}
