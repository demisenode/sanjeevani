import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { extractOrderDraft } from "@/lib/sarvam/client";
import {
  expandFrequencyDefaults,
  extractRequestSchema,
} from "@/lib/sarvam/order-extract";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can extract order drafts.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, extractRequestSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status")
    .eq("id", parsed.data.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Orders can only be extracted for admitted patients." },
      { status: 409 },
    );
  }

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("drug_name")
    .eq("admission_id", parsed.data.admissionId)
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
