import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["doctor"], "Only doctors can mark discharge readiness.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("mark_discharge_ready", {
    p_admission: parsedId.id,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not mark admission discharge-ready.",
      "api/admissions/discharge-ready",
    );
  }
  return NextResponse.json({ ok: true });
}
