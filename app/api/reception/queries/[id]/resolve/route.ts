import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { queryActionSchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can resolve queries.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "query ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, queryActionSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("resolve_reception_query", {
    p_query: parsedId.id,
    p_note: parsed.data.note,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not resolve query.", "api/reception/queries/resolve");
  }
  return NextResponse.json({ ok: true });
}
