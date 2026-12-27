import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole } from "@/lib/api";
import {
  MAX_DOCUMENT_BYTES,
  PATIENT_DOCUMENTS_BUCKET,
  detectDocumentMime,
} from "@/lib/documents";
import { firstRelated } from "@/lib/reception";
import { safeSarvamErrorSummary } from "@/lib/reception-ai";
import {
  signDocAiJobToken,
  startReceptionDocClassify,
  startReceptionDocExtract,
} from "@/lib/sarvam/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const EXTENSION_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export async function POST(
  _request: Request,
  context: { params: Promise<{ versionId: string }> },
) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can analyze documents.",
  );
  if (auth.error) return auth.error;

  const { versionId: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "document version ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { data: version, error } = await supabase
    .from("patient_document_versions")
    .select(
      "id, storage_path, upload_status, voided_at, mime_type, patient_documents(admissions(status))",
    )
    .eq("id", parsedId.id)
    .maybeSingle();

  if (error) {
    console.error("[api/reception/documents/analyze] lookup failed:", safeSarvamErrorSummary(error));
    return NextResponse.json({ error: "Could not load document." }, { status: 500 });
  }
  if (!version || version.upload_status !== "ready" || version.voided_at) {
    return NextResponse.json({ error: "Ready document version not found." }, { status: 404 });
  }

  const doc = firstRelated(version.patient_documents);
  const admission = firstRelated(doc?.admissions);
  if (admission?.status === "cancelled") {
    return NextResponse.json(
      { error: "Cancelled stays are read-only and cannot be analyzed." },
      { status: 409 },
    );
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(PATIENT_DOCUMENTS_BUCKET)
    .download(version.storage_path);

  if (downloadError || !blob) {
    console.error("[api/reception/documents/analyze] download failed:", safeSarvamErrorSummary(downloadError));
    return NextResponse.json({ error: "Could not read document file." }, { status: 500 });
  }

  if (blob.size <= 0 || blob.size > MAX_DOCUMENT_BYTES) {
    return NextResponse.json({ error: "Document size is invalid for analysis." }, { status: 422 });
  }

  const headerBytes = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  const detectedMime = detectDocumentMime(headerBytes);
  if (!detectedMime || detectedMime !== version.mime_type) {
    return NextResponse.json(
      { error: "Document contents do not match the declared file type." },
      { status: 422 },
    );
  }

  const ext = EXTENSION_BY_MIME[detectedMime] ?? "bin";
  const safeName = `${version.id}.${ext}`;
  const fileForClassify = new File([blob], safeName, { type: detectedMime });
  const fileForExtract = new File([blob], safeName, { type: detectedMime });

  try {
    const [classifyResult, extractResult] = await Promise.allSettled([
      startReceptionDocClassify(fileForClassify),
      startReceptionDocExtract(fileForExtract),
    ]);

    const classifyJobId =
      classifyResult.status === "fulfilled" ? classifyResult.value : null;
    const extractJobId =
      extractResult.status === "fulfilled" ? extractResult.value : null;

    if (!classifyJobId && !extractJobId) {
      if (classifyResult.status === "rejected") {
        console.error(
          "[api/reception/documents/analyze] classify failed:",
          safeSarvamErrorSummary(classifyResult.reason),
        );
      }
      if (extractResult.status === "rejected") {
        console.error(
          "[api/reception/documents/analyze] extract failed:",
          safeSarvamErrorSummary(extractResult.reason),
        );
      }
      return NextResponse.json(
        { error: "Sarvam DocAI could not start analysis. Verify the file manually." },
        { status: 502 },
      );
    }

    const userId = auth.session.userId;
    return NextResponse.json(
      {
        ok: true,
        classifyJobId,
        classifyToken: classifyJobId
          ? signDocAiJobToken({ jobId: classifyJobId, kind: "classify", versionId: version.id, userId })
          : null,
        extractJobId,
        extractToken: extractJobId
          ? signDocAiJobToken({ jobId: extractJobId, kind: "extract", versionId: version.id, userId })
          : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api/reception/documents/analyze] failed:", safeSarvamErrorSummary(err));
    return NextResponse.json(
      { error: "Sarvam DocAI is unavailable right now. Verify the file manually." },
      { status: 502 },
    );
  }
}
