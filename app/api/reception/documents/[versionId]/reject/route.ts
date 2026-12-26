import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { documentReasonSchema } from "@/lib/documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can reject documents.");
  if (auth.error) return auth.error;

  const { versionId: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "document version ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, documentReasonSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reject_document_version", {
    p_version: parsedId.id,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not reject document.", "api/reception/documents/reject");
  }
  return NextResponse.json({ ok: true });
}
