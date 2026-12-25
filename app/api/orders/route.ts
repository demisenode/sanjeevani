import { NextResponse } from "next/server";
import { createOrderSchema, findOrderWarnings } from "@/lib/orders";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "doctor") {
    return NextResponse.json({ error: "Only doctors can create orders." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid order input." },
      { status: 400 },
    );
  }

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
    return NextResponse.json({ error: ordersError.message }, { status: 500 });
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
    return NextResponse.json({ error: rpcError.message }, { status: 400 });
  }

  return NextResponse.json({ id: orderId, warnings }, { status: 201 });
}
