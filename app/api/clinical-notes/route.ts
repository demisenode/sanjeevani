import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import {
  clinicalNoteHistoryQuerySchema,
  createClinicalNoteSchema,
} from "@/lib/clinical-notes";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const auth = await requireStaffRole(
    ["nurse", "doctor"],
    "Only nurses or doctors can view clinical note history.",
  );
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const parsed = clinicalNoteHistoryQuerySchema.safeParse({
    admissionId: searchParams.get("admissionId"),
    limit: searchParams.get("limit") ?? undefined,
    cursor: searchParams.get("cursor") ?? undefined,
    onlyWithNotes: searchParams.get("onlyWithNotes") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid query parameters." },
      { status: 400 },
    );
  }

  const { admissionId, limit, cursor, onlyWithNotes } = parsed.data;
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("clinical_notes")
    .select(
      "id, bp_systolic, bp_diastolic, pulse, temp_c, spo2, note_text, ai_feedback, ai_feedback_at, created_at, profiles:author_id(full_name)",
    )
    .eq("admission_id", admissionId)
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (cursor) {
    query = query.lt("created_at", cursor);
  }
  if (onlyWithNotes) {
    query = query.not("note_text", "is", null);
  }

  const { data, error } = await query;
  if (error) {
    console.error("[api/clinical-notes] history query failed:", error);
    return NextResponse.json(
      { error: "Failed to load clinical note history." },
      { status: 500 },
    );
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore ? pageRows[pageRows.length - 1]?.created_at ?? null : null;

  const notes = pageRows.map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id,
      bp_systolic: row.bp_systolic,
      bp_diastolic: row.bp_diastolic,
      pulse: row.pulse,
      temp_c: row.temp_c,
      spo2: row.spo2,
      note_text: row.note_text,
      ai_feedback: row.ai_feedback ?? null,
      ai_feedback_at: row.ai_feedback_at ?? null,
      created_at: row.created_at,
      author_name:
        (profile as { full_name?: string } | null)?.full_name ?? "Ward staff",
    };
  });

  return NextResponse.json({ notes, nextCursor });
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["nurse", "doctor"],
    "Only nurses or doctors can record vitals and handoff notes.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createClinicalNoteSchema);
  if (parsed.error) return parsed.error;

  const input = parsed.data;
  const supabase = await createSupabaseServerClient();

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status")
    .eq("id", input.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Notes can only be recorded for admitted patients." },
      { status: 409 },
    );
  }

  const { data: note, error: insertError } = await supabase
    .from("clinical_notes")
    .insert({
      admission_id: input.admissionId,
      author_id: auth.session.userId,
      bp_systolic: input.bpSystolic ?? null,
      bp_diastolic: input.bpDiastolic ?? null,
      pulse: input.pulse ?? null,
      temp_c: input.tempC ?? null,
      spo2: input.spo2 ?? null,
      note_text: input.noteText ? input.noteText : null,
      ai_feedback: input.aiFeedback ?? null,
      ai_feedback_at: input.aiFeedback ? new Date().toISOString() : null,
    })
    .select("id, admission_id, created_at")
    .single();

  if (insertError) {
    console.error("[api/clinical-notes] insert failed:", insertError);
    return NextResponse.json(
      { error: "Failed to save clinical note." },
      { status: 500 },
    );
  }

  return NextResponse.json({ note }, { status: 201 });
}
