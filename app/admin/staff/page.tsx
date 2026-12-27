import { redirect } from "next/navigation";
import { AdminStaffPanel } from "@/components/admin/admin-staff-panel";
import { getStaffSession } from "@/lib/supabase/server";

export default async function AdminStaffPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "admin") redirect("/login");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">Staff & access management</h1>
        <p className="text-sm text-muted-foreground">
          Create accounts with one-time temporary passwords. Accounts are deactivated, never deleted.
        </p>
      </div>
      <AdminStaffPanel currentAdminId={session.userId} />
    </div>
  );
}
