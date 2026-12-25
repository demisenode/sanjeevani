import { NextResponse } from "next/server";
import {
  draftSourceMatchesActiveOrders,
  publishInstructionSchema,
} from "@/lib/instructions";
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
    .select("id, status, checks, patient_id, language, source_en")
    .eq("id", parsed.data.id)
    .single();

  if (fetchError || !row) {
    return NextResponse.json({ error: "Instruction draft not found." }, { status: 404 });
  }

  const checksOk =
    Boolean(row.checks) &&
    typeof row.checks === "object" &&
    (row.checks as { ok?: unknown }).ok === true;

  const { data: activeOrders, error: ordersError } = await admin
    .from("medication_orders")
    .select("drug_name, dose, route, times, food, days")
    .eq("patient_id", row.patient_id)
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: true });

  if (ordersError) {
    return NextResponse.json({ error: ordersError.message }, { status: 500 });
  }

  const ordersChangedAfterDraft = !draftSourceMatchesActiveOrders(
    row.source_en,
    activeOrders ?? [],
  );

  const decision = canPublishInstruction({
    checksOk,
    status: row.status,
    ordersChangedAfterDraft,
  });

  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.reason ?? "Instruction cannot be published." },
      { status: 409 },
    );
  }

  // Supersede older approved versions for the same patient + language first so the
  // family page can never keep serving outdated advice. Doing this before the approval
  // update means a failure leaves no approved instruction rather than two approved versions.
  const { error: supersedeError } = await admin
    .from("bedside_instructions")
    .update({ status: "stale" })
    .eq("patient_id", row.patient_id)
    .eq("language", row.language)
    .eq("status", "approved")
    .neq("id", row.id);

  if (supersedeError) {
    return NextResponse.json({ error: supersedeError.message }, { status: 500 });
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
