import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createBedSchema, type AdminBedRow, type BedStatus } from "@/lib/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_list_beds");
  if (error) {
    return safeRpcErrorResponse(error, "Could not load ward beds.", "admin/beds GET");
  }

  const beds: AdminBedRow[] = (data ?? []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    label: String(row.label),
    ward: String(row.ward),
    status: row.status as BedStatus,
    active: Boolean(row.active),
    maintenanceReason: row.maintenance_reason ? String(row.maintenance_reason) : null,
    isOccupied: Boolean(row.is_occupied),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }));

  return NextResponse.json({ beds }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createBedSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_create_bed", {
    p_label: parsed.data.label,
    p_ward: parsed.data.ward,
  });

  if (error) {
    return safeRpcErrorResponse(error, "Could not create bed.", "admin/beds POST");
  }

  return NextResponse.json({ bed: data?.[0] ?? null }, { status: 201, headers: NO_STORE });
}
