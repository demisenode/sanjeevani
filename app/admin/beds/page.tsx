import { redirect } from "next/navigation";
import { AdminBedsPanel } from "@/components/admin/admin-beds-panel";
import { getStaffSession } from "@/lib/supabase/server";

export default async function AdminBedsPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "admin") redirect("/login");

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-ink">Hospital & bed configuration</h1>
        <p className="text-sm text-muted-foreground">
          Manage wards and bed availability. Occupied beds cannot be set to maintenance or inactive.
        </p>
      </div>
      <AdminBedsPanel />
    </div>
  );
}
