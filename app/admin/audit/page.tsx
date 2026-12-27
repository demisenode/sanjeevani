import { redirect } from "next/navigation";
import { AdminAuditPanel } from "@/components/admin/admin-audit-panel";
import { getStaffSession } from "@/lib/supabase/server";

export default async function AdminAuditPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "admin") redirect("/login");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">Audit log & emergency controls</h1>
        <p className="text-sm text-muted-foreground">
          Monitor administrative and reception actions. Revoke active QR tokens if compromised.
        </p>
      </div>
      <AdminAuditPanel />
    </div>
  );
}
