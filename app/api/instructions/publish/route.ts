import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import {
  draftSourceMatchesActiveOrders,
  publishInstructionSchema,
} from "@/lib/instructions";
import { canPublishInstruction } from "@/lib/safety-gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can approve and publish instructions.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, publishInstructionSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: row, error: fetchError } = await supabase
    .from("bedside_instructions")
    .select("id, status, checks, admission_id, language, source_en")
    .eq("id", parsed.data.id)
    .single();

  if (fetchError || !row) {
    return NextResponse.json({ error: "Instruction draft not found." }, { status: 404 });
  }

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status, clinically_cleared_at, discharge_ready_at")
    .eq("id", row.admission_id)
    .single();
  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Instructions can only be published for admitted patients." },
      { status: 409 },
    );
  }
  if (!admission.clinically_cleared_at) {
    return NextResponse.json(
      { error: "Clinical clearance is required before publishing instructions." },
      { status: 409 },
    );
  }
  if (admission.discharge_ready_at) {
    return NextResponse.json(
      { error: "Admission is ready for discharge. Withdraw discharge readiness first." },
      { status: 409 },
    );
  }

  const checksOk =
    Boolean(row.checks) &&
    typeof row.checks === "object" &&
    (row.checks as { ok?: unknown }).ok === true;

  const { data: activeOrders, error: ordersError } = await supabase
    .from("medication_orders")
    .select("id, drug_name, dose, route, times, food, days, created_at")
    .eq("admission_id", row.admission_id)
    .in("status", ["prescribed", "dispensed"])
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (ordersError) {
    console.error("[api/instructions/publish] failed to load orders:", ordersError);
    return NextResponse.json(
      { error: "Failed to verify active medication orders." },
      { status: 500 },
    );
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

  const { data: rows, error: rpcError } = await supabase.rpc(
    "publish_instruction",
    { p_instruction: row.id },
  );

  if (rpcError) {
    const message = rpcError.message ?? "";
    if (
      message.includes("stale") ||
      message.includes("already published") ||
      message.includes("safety checks") ||
      message.includes("not admitted") ||
      message.includes("not clinically cleared") ||
      message.includes("ready for discharge")
    ) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    console.error("[api/instructions/publish] publish_instruction RPC failed:", rpcError);
    return NextResponse.json(
      { error: "Failed to publish instruction." },
      { status: 500 },
    );
  }

  const updated = Array.isArray(rows) ? rows[0] : rows;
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
