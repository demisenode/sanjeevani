import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can discharge patients.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("discharge_admission", {
    p_admission: parsedId.id,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not discharge patient.",
      "api/reception/admissions/discharge",
    );
  }
  return NextResponse.json({ ok: true });
}
