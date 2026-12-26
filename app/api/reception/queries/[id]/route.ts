import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { updateQuerySchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can update queries.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "query ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, updateQuerySchema);
  if (parsed.error) return parsed.error;
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_reception_query", {
    p_query: parsedId.id,
    p_category: input.category,
    p_note: input.note,
    p_admission: input.admissionId ?? null,
    p_caller_name: input.callerName ?? null,
    p_caller_phone: input.callerPhone ?? null,
    p_assignee: input.assigneeId ?? null,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not update query.", "api/reception/queries/update");
  }
  return NextResponse.json({ ok: true });
}
