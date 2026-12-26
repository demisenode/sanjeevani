import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import {
  MAX_DOCUMENT_BYTES,
  PATIENT_DOCUMENTS_BUCKET,
  uploadIntentSchema,
} from "@/lib/documents";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can upload patient documents.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, uploadIntentSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_document_upload", {
    p_admission: input.admissionId,
    p_category: input.category,
    p_label: input.label,
    p_document_id: input.documentId ?? null,
    p_file_name: input.fileName,
    p_mime_type: input.mimeType,
    p_size_bytes: input.sizeBytes,
  });
  if (error) {
    return safeRpcErrorResponse(
      error,
      "Could not prepare document upload.",
      "api/reception/documents/upload-intent",
    );
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json({ error: "Could not prepare document upload." }, { status: 500 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(PATIENT_DOCUMENTS_BUCKET)
    .createSignedUploadUrl(row.storage_path);
  if (signError || !signed) {
    console.error("[api/reception/documents/upload-intent] sign failed:", signError);
    await supabase.rpc("finalize_document_version", {
      p_version: row.version_id,
      p_valid: false,
      p_mime_type: null,
      p_size_bytes: null,
    });
    return NextResponse.json(
      { error: "Could not create a secure upload URL. Try again." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      documentId: row.document_id,
      versionId: row.version_id,
      version: row.version,
      storagePath: row.storage_path,
      signedUrl: signed.signedUrl,
      token: signed.token,
      mimeType: input.mimeType,
      maxBytes: MAX_DOCUMENT_BYTES,
    },
    { status: 201 },
  );
}
