import { APP_NAME, ROLE_LABELS, type UserRole } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { PrototypeBanner } from "@/components/prototype-banner";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { SignOutButton } from "@/components/sign-out-button";

interface StaffShellProps {
  role: UserRole;
  fullName: string;
  children: React.ReactNode;
}

export function StaffShell({ role, fullName, children }: StaffShellProps) {
  return (
    <div className="min-h-screen bg-[#EEF2F6] text-[#0F172A]">
      <PrototypeBanner />
      <header className="border-b-[3px] border-[#F59E0B] bg-[#0F3D6E] text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <SanjeevaniLogo variant="white" className="h-8 w-8" />
            <span className="text-xl font-bold tracking-tight leading-none">{APP_NAME}</span>
            <span className="hidden text-sm text-white/75 sm:inline">{fullName}</span>
          </div>
          <div className="flex items-center gap-3">
            <Badge className="bg-white/15 px-3 py-1.5 text-white">{ROLE_LABELS[role]}</Badge>
            <div className="[&_button]:border-white/30 [&_button]:bg-white/10 [&_button]:text-white [&_button]:hover:bg-white/20">
              <SignOutButton />
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
