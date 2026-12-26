import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createQuerySchema } from "@/lib/reception";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(["receptionist"], "Only receptionists can create queries.");
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createQuerySchema);
  if (parsed.error) return parsed.error;
  const input = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_reception_query", {
    p_category: input.category,
    p_note: input.note,
    p_admission: input.admissionId ?? null,
    p_caller_name: input.callerName ?? null,
    p_caller_phone: input.callerPhone ?? null,
    p_assignee: input.assigneeId ?? null,
  });
  if (error) {
    return safeRpcErrorResponse(error, "Could not create query.", "api/reception/queries");
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json({ error: "Could not create query." }, { status: 500 });
  }
  return NextResponse.json(
    { ok: true, id: row.id, status: row.status, createdAt: row.created_at },
    { status: 201 },
  );
}
