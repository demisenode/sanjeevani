import { NextResponse } from "next/server";
import { parseUuidParam, requireStaffRole } from "@/lib/api";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["doctor"], "Only doctors can stop orders.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "order ID");
  if (parsedId.error) return parsedId.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("stop_order", { p_order: parsedId.id });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
