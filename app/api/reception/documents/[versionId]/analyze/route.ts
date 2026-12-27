import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole } from "@/lib/api";
import { PATIENT_DOCUMENTS_BUCKET } from "@/lib/documents";
import {
  startReceptionDocClassify,
  startReceptionDocExtract,
} from "@/lib/sarvam/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
    .select("id, storage_path, upload_status, voided_at, original_file_name, mime_type")
    .eq("id", parsedId.id)
    .maybeSingle();

  if (error) {
    console.error("[api/reception/documents/analyze] lookup failed:", error);
    return NextResponse.json({ error: "Could not load document." }, { status: 500 });
  }
  if (!version || version.upload_status !== "ready" || version.voided_at) {
    return NextResponse.json({ error: "Ready document version not found." }, { status: 404 });
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(PATIENT_DOCUMENTS_BUCKET)
    .download(version.storage_path);

  if (downloadError || !blob) {
    console.error("[api/reception/documents/analyze] download failed:", downloadError);
    return NextResponse.json({ error: "Could not read document file." }, { status: 500 });
  }

  const buffer = await blob.arrayBuffer();
  const fileForClassify = new File([buffer], version.original_file_name, {
    type: version.mime_type,
  });
  const fileForExtract = new File([buffer], version.original_file_name, {
    type: version.mime_type,
  });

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
        console.error("[api/reception/documents/analyze] classify failed:", classifyResult.reason);
      }
      if (extractResult.status === "rejected") {
        console.error("[api/reception/documents/analyze] extract failed:", extractResult.reason);
      }
      return NextResponse.json(
        { error: "Sarvam DocAI could not start analysis. Verify the file manually." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      classifyJobId,
      extractJobId,
    });
  } catch (err) {
    console.error("[api/reception/documents/analyze] failed:", err);
    return NextResponse.json(
      { error: "Sarvam DocAI is unavailable right now. Verify the file manually." },
      { status: 502 },
    );
  }
}
