import { HeartPulse } from "lucide-react";
import { APP_NAME, ROLE_LABELS, type UserRole } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { PrototypeBanner } from "@/components/prototype-banner";
import { SignOutButton } from "@/components/sign-out-button";

interface StaffShellProps {
  role: UserRole;
  fullName: string;
  children: React.ReactNode;
}

export function StaffShell({ role, fullName, children }: StaffShellProps) {
  return (
    <div className="min-h-screen bg-[#F7F9F8] text-[#102A2E]">
      <PrototypeBanner />
      <header className="border-b border-[#DCE5E4] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0F6E6E] text-white">
              <HeartPulse className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-lg font-semibold leading-none">{APP_NAME}</p>
              <p className="mt-1 text-xs text-[#4A6467]">Ward Medication Loop</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-none">{fullName}</p>
            </div>
            <Badge variant="neutral">{ROLE_LABELS[role]}</Badge>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
