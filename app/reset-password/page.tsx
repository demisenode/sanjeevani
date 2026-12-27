import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/reset-password-form";
import { StaffShell } from "@/components/staff-shell";
import { roleHomePath } from "@/lib/auth";
import { getStaffSession } from "@/lib/supabase/server";

export default async function ResetPasswordPage() {
  const session = await getStaffSession();
  if (!session) redirect("/login");
  if (!session.mustResetPassword) redirect(roleHomePath(session.role));

  return (
    <StaffShell role={session.role} fullName={session.fullName}>
      <div className="py-8">
        <ResetPasswordForm />
      </div>
    </StaffShell>
  );
}
