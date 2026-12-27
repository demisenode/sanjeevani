import { NextResponse } from "next/server";
import { parseJsonBody, parseUuidParam, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { updateBedSchema } from "@/lib/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const { id: rawId } = await context.params;
  const idParsed = parseUuidParam(rawId, "bed ID");
  if (idParsed.error) return idParsed.error;

  const parsed = await parseJsonBody(request, updateBedSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_update_bed", {
    p_bed_id: idParsed.id,
    p_label: parsed.data.label ?? null,
    p_ward: parsed.data.ward ?? null,
    p_status: parsed.data.status ?? null,
    p_maintenance_reason: parsed.data.maintenanceReason ?? null,
  });

  if (error) {
    return safeRpcErrorResponse(error, "Could not update bed.", "admin/beds PATCH");
  }

  return NextResponse.json({ bed: data?.[0] ?? null }, { headers: NO_STORE });
}
