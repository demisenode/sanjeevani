import { NextResponse } from "next/server";
import { publishInstructionSchema } from "@/lib/instructions";
import { canPublishInstruction } from "@/lib/safety-gate";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "doctor") {
    return NextResponse.json(
      { error: "Only doctors can approve and publish instructions." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = publishInstructionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid instruction ID." },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: row, error: fetchError } = await admin
    .from("bedside_instructions")
    .select("id, status, checks")
    .eq("id", parsed.data.id)
    .single();

  if (fetchError || !row) {
    return NextResponse.json({ error: "Instruction draft not found." }, { status: 404 });
  }

  const checksOk =
    Boolean(row.checks) &&
    typeof row.checks === "object" &&
    (row.checks as { ok?: unknown }).ok === true;

  const decision = canPublishInstruction({
    checksOk,
    status: row.status,
    ordersChangedAfterDraft: false,
  });

  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.reason ?? "Instruction cannot be published." },
      { status: 409 },
    );
  }

  const approvedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await admin
    .from("bedside_instructions")
    .update({
      status: "approved",
      approved_by: session.userId,
      approved_at: approvedAt,
    })
    .eq("id", row.id)
    .eq("status", "draft")
    .select("id, status, approved_at")
    .maybeSingle();

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  if (!updated) {
    return NextResponse.json(
      { error: "Draft became stale or already published. Refresh and try again." },
      { status: 409 },
    );
  }

  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    approvedAt: updated.approved_at,
  });
}
