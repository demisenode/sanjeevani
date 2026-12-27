import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole, safeRpcErrorResponse } from "@/lib/api";
import { createStaffSchema, type AdminStaffRow } from "@/lib/admin";
import { generateTemporaryPassword } from "@/lib/admin-password";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/constants";

const NO_STORE = { "Cache-Control": "no-store" } as const;

export async function GET(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const roleFilter = url.searchParams.get("role")?.trim() ?? "";
  const statusFilter = url.searchParams.get("status")?.trim() ?? "";
  const query = url.searchParams.get("q")?.trim().toLowerCase() ?? "";

  const supabase = await createSupabaseServerClient();
  const { data: profiles, error: profileError } = await supabase
    .from("staff_profiles")
    .select("id, full_name, role, staff_code, department, is_active, must_reset_password, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (profileError) {
    return safeRpcErrorResponse(profileError, "Could not load staff directory.", "admin/staff GET");
  }

  const adminClient = createSupabaseAdminClient();
  const emailById = new Map<string, string>();
  const perPage = 200;
  for (let page = 1; page <= 20; page += 1) {
    const { data: usersData, error: usersError } = await adminClient.auth.admin.listUsers({
      page,
      perPage,
    });
    if (usersError) {
      console.error("[admin/staff GET] listUsers error:", usersError.message);
      return NextResponse.json(
        { error: "Could not load staff emails from auth service." },
        { status: 502, headers: NO_STORE },
      );
    }
    const batch = usersData?.users ?? [];
    for (const user of batch) {
      if (user.id && user.email) emailById.set(user.id, user.email);
    }
    if (batch.length < perPage) break;
  }

  const rows: AdminStaffRow[] = (profiles ?? [])
    .map((p) => ({
      id: p.id,
      email: emailById.get(p.id) ?? null,
      fullName: p.full_name,
      role: p.role as UserRole,
      staffCode: p.staff_code ?? null,
      department: p.department ?? null,
      isActive: Boolean(p.is_active),
      mustResetPassword: Boolean(p.must_reset_password),
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    }))
    .filter((row) => {
      if (roleFilter && roleFilter !== "all" && row.role !== roleFilter) return false;
      if (statusFilter === "active" && !row.isActive) return false;
      if (statusFilter === "inactive" && row.isActive) return false;
      if (query) {
        const hay = `${row.fullName} ${row.email ?? ""} ${row.staffCode ?? ""} ${row.department ?? ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

  return NextResponse.json({ staff: rows }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const auth = await requireStaffRole(["admin"], "Admin access required.");
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createStaffSchema);
  if (parsed.error) return parsed.error;

  const temporaryPassword = generateTemporaryPassword(16);
  const adminClient = createSupabaseAdminClient();
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email: parsed.data.email,
    password: temporaryPassword,
    email_confirm: true,
    app_metadata: { role: parsed.data.role },
    user_metadata: { full_name: parsed.data.fullName, role: parsed.data.role },
  });

  if (createError || !created.user) {
    return NextResponse.json(
      { error: createError?.message || "Could not create staff auth account." },
      { status: 400, headers: NO_STORE },
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: profileRows, error: rpcError } = await supabase.rpc("admin_upsert_staff_profile", {
    p_id: created.user.id,
    p_full_name: parsed.data.fullName,
    p_role: parsed.data.role,
    p_staff_code: parsed.data.staffCode,
    p_department: parsed.data.department ?? null,
    p_is_active: true,
    p_must_reset_password: true,
    p_action: "staff.created",
    p_reason: null,
  });

  if (rpcError || !Array.isArray(profileRows) || profileRows.length === 0) {
    // Roll back orphan auth user on profile failure so email stays usable.
    const { error: rollbackErr } = await adminClient.auth.admin.deleteUser(created.user.id);
    if (rollbackErr) {
      console.error(
        `[admin/staff POST] failed to roll back orphan auth user ${created.user.id}:`,
        rollbackErr.message,
      );
    }
    return safeRpcErrorResponse(
      rpcError ?? { message: "Could not save staff profile." },
      "Could not save staff profile.",
      "admin/staff POST",
    );
  }

  const p = profileRows[0];
  const staff: AdminStaffRow = {
    id: p.id,
    email: created.user.email ?? parsed.data.email,
    fullName: p.full_name,
    role: p.role as UserRole,
    staffCode: p.staff_code ?? null,
    department: p.department ?? null,
    isActive: Boolean(p.is_active),
    mustResetPassword: Boolean(p.must_reset_password),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };

  return NextResponse.json(
    { staff, temporaryPassword },
    { status: 201, headers: NO_STORE },
  );
}
