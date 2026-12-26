import { APP_NAME, PROTOTYPE_NOTICE, ROLE_LABELS, type UserRole } from "@/lib/constants";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { SignOutButton } from "@/components/sign-out-button";
import { cn } from "@/lib/utils";

interface StaffShellProps {
  role: UserRole;
  fullName: string;
  children: React.ReactNode;
  headerActions?: React.ReactNode;
  /** Allows routes with a floating bottom dock to control their own container width and bottom clearance. */
  mainClassName?: string;
}

export function StaffShell({
  role,
  fullName,
  children,
  headerActions,
  mainClassName,
}: StaffShellProps) {
  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-border-soft bg-canvas/95 pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex h-[60px] max-w-[1120px] items-center justify-between gap-2 px-4 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <SanjeevaniLogo variant="tulsi" className="h-7 w-7" />
            <div className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-2.5">
              <span className="font-display text-xl leading-none font-bold tracking-[-0.02em] text-brand sm:text-2xl">
                {APP_NAME}
              </span>
              <span className="text-xs leading-tight font-medium whitespace-nowrap text-accent-warm sm:hidden">
                {PROTOTYPE_NOTICE}
              </span>
            </div>
            <span className="hidden shrink-0 items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold whitespace-nowrap text-muted-foreground sm:inline-flex">
              {ROLE_LABELS[role]}
              <span className="hidden md:inline">&nbsp;· {fullName}</span>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {headerActions}
            <span
              role="note"
              className="hidden items-center rounded-full border border-border-soft bg-surface-alt/80 px-3 py-1 text-xs font-semibold whitespace-nowrap text-accent-warm sm:inline-flex"
            >
              {PROTOTYPE_NOTICE}
            </span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className={cn("mx-auto max-w-[1120px] px-4 py-5 sm:px-6", mainClassName)}>
        {children}
      </main>
    </div>
  );
}
