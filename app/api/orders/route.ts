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

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id, allergies, status")
    .eq("id", input.patientId)
    .single();

  if (patientError || !patient) {
    return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  }
  if (patient.status !== "admitted") {
    return NextResponse.json(
      { error: "Orders can only be created for admitted patients." },
      { status: 409 },
    );
  }

  const { data: activeOrders, error: ordersError } = await supabase
    .from("medication_orders")
    .select("drug_name")
    .eq("patient_id", input.patientId)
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
    patient.allergies,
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
    p_patient: input.patientId,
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
