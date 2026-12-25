import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole } from "@/lib/api";
import { recordDoseSchema } from "@/lib/orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["nurse"], "Only nurses can record doses.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "dose ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, recordDoseSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("record_dose", {
    p_dose: parsedId.id,
    p_status: parsed.data.status,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
