import { APP_NAME, ROLE_LABELS, type UserRole } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
import { PrototypeBanner } from "@/components/prototype-banner";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { Separator } from "@/components/ui/separator";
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
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <SanjeevaniLogo variant="teal" className="h-7 w-7" />
            <span className="text-xl font-bold tracking-tight leading-none">{APP_NAME}</span>
            <Separator orientation="vertical" className="hidden h-5 bg-[#DCE5E4] sm:block" />
            <span className="hidden text-sm text-[#4A6467] sm:inline">{fullName}</span>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="neutral" className="px-3 py-1.5">
              {ROLE_LABELS[role]}
            </Badge>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
