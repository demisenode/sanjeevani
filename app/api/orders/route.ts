import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createOrderSchema, findOrderWarnings } from "@/lib/orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can create orders.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createOrderSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status, allergies, clinically_cleared_at, discharge_ready_at")
    .eq("id", input.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Orders can only be created for admitted patients." },
      { status: 409 },
    );
  }
  if (!admission.clinically_cleared_at) {
    return NextResponse.json(
      { error: "Doctor or nurse must verify allergies and diagnosis before orders can be created." },
      { status: 409 },
    );
  }
  if (admission.discharge_ready_at) {
    return NextResponse.json(
      { error: "Admission is ready for discharge. Withdraw discharge readiness to add orders." },
      { status: 409 },
    );
  }

  const { data: activeOrders, error: ordersError } = await supabase
    .from("medication_orders")
    .select("drug_name")
    .eq("admission_id", input.admissionId)
    .in("status", ["prescribed", "dispensed"]);

  if (ordersError) {
    console.error("[api/orders] failed to load active orders:", ordersError);
    return NextResponse.json(
      { error: "Failed to check existing medication orders." },
      { status: 500 },
    );
  }

  const warnings = findOrderWarnings(
    input.drugName,
    admission.allergies,
    (activeOrders ?? []).map((row) => row.drug_name),
  );

  if (warnings.length > 0 && !input.acknowledgedWarnings) {
    return NextResponse.json(
      {
        error: "Blocking safety check requires acknowledgement before saving.",
        requiresAcknowledgement: true,
        warnings,
      },
      { status: 409 },
    );
  }

  const { data: orderId, error: rpcError } = await supabase.rpc("create_order", {
    p_admission: input.admissionId,
    p_drug: input.drugName,
    p_dose: input.dose,
    p_route: input.route,
    p_times: input.times,
    p_food: input.food,
    p_days: input.days,
  });

  if (rpcError) {
    return safeRpcErrorResponse(rpcError, "Could not create medication order.", "api/orders");
  }

  return NextResponse.json({ id: orderId, warnings }, { status: 201 });
}
