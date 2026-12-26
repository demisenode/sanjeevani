import { NextResponse } from "next/server";
import {
  parseJsonBody,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import {
  MAX_DOCUMENT_BYTES,
  PATIENT_DOCUMENTS_BUCKET,
  finalizeDocumentSchema,
  validateUploadedDocument,
} from "@/lib/documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can finalize patient documents.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, finalizeDocumentSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: uploadData, error: uploadError } = await supabase.rpc("get_document_upload", {
    p_version: parsed.data.versionId,
  });
  if (uploadError) {
    return safeRpcErrorResponse(
      uploadError,
      "Could not load document upload.",
      "api/reception/documents/finalize",
    );
  }
  const upload = Array.isArray(uploadData) ? uploadData[0] : uploadData;
  if (!upload) {
    return NextResponse.json({ error: "Document upload not found." }, { status: 404 });
  }
  if (upload.upload_status !== "uploading") {
    return NextResponse.json(
      { error: "This document version has already been finalized." },
      { status: 409 },
    );
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(PATIENT_DOCUMENTS_BUCKET)
    .download(upload.storage_path);

  let validation: ReturnType<typeof validateUploadedDocument>;
  if (downloadError || !blob) {
    validation = { ok: false, reason: "Uploaded file was not found in storage." };
  } else if (blob.size > MAX_DOCUMENT_BYTES) {
    validation = { ok: false, reason: "File exceeds the 10 MB limit." };
  } else {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    validation = validateUploadedDocument({
      declaredMime: upload.mime_type,
      bytes,
    });
  }

  const { error: finalizeError } = await supabase.rpc("finalize_document_version", {
    p_version: parsed.data.versionId,
    p_valid: validation.ok,
    p_mime_type: validation.ok ? validation.mimeType : null,
    p_size_bytes: validation.ok ? validation.sizeBytes : null,
  });
  if (finalizeError) {
    return safeRpcErrorResponse(
      finalizeError,
      "Could not finalize document upload.",
      "api/reception/documents/finalize",
    );
  }

  if (!validation.ok) {
    return NextResponse.json({ error: validation.reason, invalid: true }, { status: 422 });
  }

  return NextResponse.json({
    ok: true,
    versionId: parsed.data.versionId,
    uploadStatus: "ready",
    verificationStatus: "pending",
    mimeType: validation.mimeType,
    sizeBytes: validation.sizeBytes,
  });
}
