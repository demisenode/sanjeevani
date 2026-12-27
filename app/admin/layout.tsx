import { redirect } from "next/navigation";
import { AdminNav } from "@/components/admin/admin-nav";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { getStaffSession } from "@/lib/supabase/server";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.mustResetPassword) redirect("/reset-password");
  if (session.role !== "admin") redirect(roleHomePath(session.role));

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <AdminNav />
      {children}
    </StaffShell>
  );
}
