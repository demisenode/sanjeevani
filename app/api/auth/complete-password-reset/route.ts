import { NextResponse } from "next/server";
import { parseJsonBody, safeRpcErrorResponse } from "@/lib/api";
import { completePasswordResetSchema } from "@/lib/admin";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";
import { roleHomePath } from "@/lib/auth";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = await parseJsonBody(request, completePasswordResetSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (updateError) {
    return NextResponse.json(
      { error: updateError.message || "Could not update password." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { error: clearError } = await supabase.rpc("clear_own_must_reset_password");
  if (clearError) {
    return safeRpcErrorResponse(
      clearError,
      "Password updated, but reset flag could not be cleared.",
      "complete-password-reset",
    );
  }

  return NextResponse.json(
    { ok: true, redirectTo: roleHomePath(session.role) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
