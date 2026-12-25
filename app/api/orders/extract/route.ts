import { NextResponse } from "next/server";
import { extractOrderDraft } from "@/lib/sarvam/client";
import {
  expandFrequencyDefaults,
  extractRequestSchema,
} from "@/lib/sarvam/order-extract";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "doctor") {
    return NextResponse.json({ error: "Only doctors can extract order drafts." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = extractRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid extraction input." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id, status")
    .eq("id", parsed.data.patientId)
    .single();

  if (patientError || !patient) {
    return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  }
  if (patient.status !== "admitted") {
    return NextResponse.json(
      { error: "Orders can only be extracted for admitted patients." },
      { status: 409 },
    );
  }

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("drug_name")
    .eq("patient_id", parsed.data.patientId)
    .in("status", ["prescribed", "dispensed"]);

  try {
    const draft = await extractOrderDraft(
      parsed.data.transcript,
      (activeOrders ?? []).map((row) => row.drug_name),
    );

    if (!draft) {
      return NextResponse.json(
        {
          error:
            "Sarvam returned no structured draft. Please fill the order fields manually.",
        },
        { status: 502 },
      );
    }

    const { times, appliedPreset } = expandFrequencyDefaults(
      parsed.data.transcript,
      draft.times,
    );

    return NextResponse.json({
      draft: { ...draft, times },
      appliedPreset,
      isDraft: true,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Extraction failed.";
    return NextResponse.json(
      { error: `Sarvam extraction failed: ${message}. Please fill the order fields manually.` },
      { status: 502 },
    );
  }
}
