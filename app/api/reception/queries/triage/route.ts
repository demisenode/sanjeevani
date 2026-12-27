import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { safeSarvamErrorSummary, triageQueryRequestSchema } from "@/lib/reception-ai";
import { triageReceptionQuery } from "@/lib/sarvam/client";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["receptionist"],
    "Only receptionists can run query triage.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, triageQueryRequestSchema);
  if (parsed.error) return parsed.error;

  try {
    const suggestion = await triageReceptionQuery(parsed.data.note);
    if (!suggestion) {
      return NextResponse.json(
        { error: "Sarvam Prism returned no suggestion. Select a category manually." },
        { status: 502 },
      );
    }
    return NextResponse.json(
      { ok: true, suggestion },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api/reception/queries/triage] Sarvam Prism failed:", safeSarvamErrorSummary(err));
    return NextResponse.json(
      { error: "Sarvam Prism is unavailable right now. Select a category manually." },
      { status: 502 },
    );
  }
}
