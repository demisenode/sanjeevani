import { NextResponse } from "next/server";
import {
  parseJsonBody,
  parseUuidParam,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import { dispenseOrderSchema } from "@/lib/orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(
    ["dispensary"],
    "Only dispensary staff can dispense orders.",
  );
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const parsedId = parseUuidParam(rawId, "order ID");
  if (parsedId.error) return parsedId.error;

  const parsed = await parseJsonBody(request, dispenseOrderSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("dispense_order", {
    p_order: parsedId.id,
    p_collector: parsed.data.collectorName,
  });

  if (error) {
    return safeRpcErrorResponse(error, "Could not dispense medication order.", "api/orders/dispense");
  }

  return NextResponse.json({ ok: true });
}
