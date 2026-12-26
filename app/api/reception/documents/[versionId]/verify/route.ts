import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can verify documents.");
  if (auth.error) return auth.error;

  const { versionId: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "document version ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("verify_document_version", {
    p_version: parsedId.id,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not verify document.", "api/reception/documents/verify");
  }
  return NextResponse.json({ ok: true });
}
