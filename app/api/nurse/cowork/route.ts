import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import {
  COWORK_SUMMARY_SCHEMA,
  COWORK_SYSTEM_PROMPT,
  buildCoworkRanking,
  buildCoworkUserPrompt,
  buildFallbackCoworkSummary,
  coworkRequestSchema,
  type CoworkResponse,
} from "@/lib/cowork";
import { chatCompletionJson } from "@/lib/sarvam/client";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(["nurse", "doctor"]);
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, coworkRequestSchema);
  if (parsed.error) return parsed.error;
  const { mode } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const recentWindowIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [
    { data: admissionRows, error: admError },
    { data: dueDoseRows, error: dueError },
    { data: recentDoseRows, error: recentError },
    { data: questionRows, error: qError },
    { data: orderRows, error: orderError },
    { data: instructionRows, error: instError },
  ] = await Promise.all([
    supabase
      .from("admissions")
      .select("id, discharge_ready_at, ward_beds!inner(label)")
      .eq("status", "admitted"),
    supabase
      .from("dose_events")
      .select("id, due_at, status, recorded_at, medication_orders!inner(admission_id)")
      .eq("status", "due"),
    supabase
      .from("dose_events")
      .select("id, due_at, status, recorded_at, medication_orders!inner(admission_id)")
      .in("status", ["held", "missed"])
      .gte("due_at", recentWindowIso),
    supabase
      .from("questions")
      .select("id, admission_id, urgent, status")
      .eq("status", "open"),
    supabase
      .from("medication_orders")
      .select("id, admission_id, status")
      .eq("status", "prescribed"),
    supabase
      .from("bedside_instructions")
      .select("id, admission_id, status")
      .eq("status", "stale"),
  ]);

  const queryError = admError ?? dueError ?? recentError ?? qError ?? orderError ?? instError;
  if (queryError) {
    console.error("[api/nurse/cowork] query failed:", queryError);
    return NextResponse.json({ error: "Could not load ward status." }, { status: 500 });
  }

  const admissions = (admissionRows ?? []).flatMap((row) => {
    const bed = firstRelated(row.ward_beds as { label: string } | Array<{ label: string }>);
    if (!bed) return [];
    return [
      {
        id: row.id,
        bed_number: bed.label,
        discharge_ready_at: row.discharge_ready_at,
      },
    ];
  });

  const doses = [...(dueDoseRows ?? []), ...(recentDoseRows ?? [])].flatMap((row) => {
    const order = firstRelated(
      row.medication_orders as
        | { admission_id: string }
        | Array<{ admission_id: string }>,
    );
    if (!order) return [];
    return [
      {
        id: row.id,
        admission_id: order.admission_id,
        due_at: row.due_at,
        status: row.status,
        recorded_at: row.recorded_at,
      },
    ];
  });

  const { items, totals } = buildCoworkRanking({
    admissions,
    doses,
    questions: questionRows ?? [],
    orders: orderRows ?? [],
    instructions: instructionRows ?? [],
  });

  const fallbackSummary = buildFallbackCoworkSummary(mode, items, totals);
  let summary = fallbackSummary;
  let aiUsed = false;
  let aiError: string | null = null;

  try {
    const completion = await chatCompletionJson<{ summary?: unknown }>({
      feature: "cowork_brief",
      systemPrompt: COWORK_SYSTEM_PROMPT,
      userPrompt: buildCoworkUserPrompt(mode, items, totals),
      jsonSchema: COWORK_SUMMARY_SCHEMA as {
        name: string;
        strict: boolean;
        schema: Record<string, unknown>;
      },
      maxTokens: 256,
    });

    if (typeof completion.summary === "string" && completion.summary.trim().length > 0) {
      summary = completion.summary.trim();
      aiUsed = true;
    } else {
      aiError = "Sarvam returned an empty summary. Showing deterministic summary instead.";
    }
  } catch (err) {
    console.warn("[api/nurse/cowork] Sarvam narration failed:", err instanceof Error ? err.message : err);
    aiError = "Sarvam AI brief unavailable. Showing deterministic ranking and summary.";
  }

  const response: CoworkResponse = {
    mode,
    generatedAt: new Date().toISOString(),
    summary,
    aiUsed,
    aiError,
    totals,
    items,
  };

  return NextResponse.json(response);
}
