import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { transferBedSchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can transfer beds.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "admission ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, transferBedSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("transfer_bed", {
    p_admission: parsedId.id,
    p_bed: parsed.data.bedId,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not transfer bed.", "api/reception/admissions/transfer");
  }
  return NextResponse.json({ ok: true });
}
