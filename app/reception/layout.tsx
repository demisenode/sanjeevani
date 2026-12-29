import { redirect } from "next/navigation";
import { ReceptionNav } from "@/components/reception/reception-nav";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { getStaffSession } from "@/lib/supabase/server";

export default async function ReceptionLayout({ children }: { children: React.ReactNode }) {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (session.mustResetPassword) redirect("/reset-password");
  if (session.role !== "receptionist") redirect(roleHomePath(session.role));

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <ReceptionNav />
      {children}
    </StaffShell>
  );
}
