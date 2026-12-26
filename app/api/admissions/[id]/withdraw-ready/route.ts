import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { withdrawReadySchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["doctor"], "Only doctors can withdraw discharge readiness.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, withdrawReadySchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("withdraw_discharge_ready", {
    p_admission: parsedId.id,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not withdraw discharge readiness.",
      "api/admissions/withdraw-ready",
    );
  }
  return NextResponse.json({ ok: true });
}
