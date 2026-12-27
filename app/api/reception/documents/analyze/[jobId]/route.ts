import { NextResponse } from "next/server";
import { requireStaffRole } from "@/lib/api";
import { docAiJobKindSchema, safeSarvamErrorSummary } from "@/lib/reception-ai";
import { pollReceptionDocAiJob, verifyDocAiJobToken } from "@/lib/sarvam/client";

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can check document analysis status.",
  );
  if (auth.error) return auth.error;

  const { jobId } = await context.params;
  if (!jobId || jobId.length > 160 || !/^[a-zA-Z0-9_-]+$/.test(jobId)) {
    return NextResponse.json({ error: "Invalid job ID." }, { status: 400 });
  }

  const url = new URL(request.url);
  const parsedKind = docAiJobKindSchema.safeParse(url.searchParams.get("kind"));
  if (!parsedKind.success) {
    return NextResponse.json({ error: "Invalid analysis kind." }, { status: 400 });
  }

  const token = url.searchParams.get("token") ?? "";
  if (
    !token ||
    !verifyDocAiJobToken(token, {
      jobId,
      kind: parsedKind.data,
      userId: auth.session.userId,
    })
  ) {
    return NextResponse.json(
      { error: "Invalid or expired analysis token." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const polled = await pollReceptionDocAiJob(jobId, parsedKind.data);
    return NextResponse.json(
      { ok: true, ...polled },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api/reception/documents/analyze/poll] failed:", safeSarvamErrorSummary(err));
    return NextResponse.json(
      { error: "Could not check Sarvam DocAI status. Review the document manually." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
