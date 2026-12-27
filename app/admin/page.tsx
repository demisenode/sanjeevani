import { redirect } from "next/navigation";
import { AdminOverviewPanel } from "@/components/admin/admin-overview-panel";
import { getStaffSession } from "@/lib/supabase/server";

export default async function AdminOverviewPage() {
  const session = await getStaffSession();
  if (!session || session.role !== "admin") redirect("/login");

  return <AdminOverviewPanel />;
}
