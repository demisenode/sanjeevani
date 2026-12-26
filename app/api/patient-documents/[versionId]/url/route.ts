import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole } from "@/lib/api";
import { SIGNED_URL_TTL_SECONDS } from "@/lib/constants";
import { PATIENT_DOCUMENTS_BUCKET } from "@/lib/documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireStaffRole(
    ["receptionist", "doctor", "nurse"],
    "You do not have access to patient documents.",
  );
  if (auth.error) return auth.error;

  const { versionId: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "document version ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { data: version, error } = await supabase
    .from("patient_document_versions")
    .select("id, storage_path, upload_status, verification_status, voided_at, original_file_name, mime_type")
    .eq("id", parsedId.id)
    .maybeSingle();
  if (error) {
    console.error("[api/patient-documents/url] lookup failed:", error);
    return NextResponse.json({ error: "Could not load document." }, { status: 500 });
  }
  if (!version || version.upload_status !== "ready") {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(PATIENT_DOCUMENTS_BUCKET)
    .createSignedUrl(version.storage_path, SIGNED_URL_TTL_SECONDS);
  if (signError || !signed?.signedUrl) {
    console.error("[api/patient-documents/url] sign failed:", signError);
    return NextResponse.json({ error: "Could not open document." }, { status: 500 });
  }

  return NextResponse.json({
    url: signed.signedUrl,
    fileName: version.original_file_name,
    mimeType: version.mime_type,
    verificationStatus: version.verification_status,
    voidedAt: version.voided_at,
  });
}
