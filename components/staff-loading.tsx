import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_NAME, PROTOTYPE_NOTICE } from "@/lib/constants";

export function StaffLoading({ label }: { label: string }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink" aria-busy="true">
      <header className="border-b border-border-soft bg-canvas/95 pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto flex h-[60px] max-w-[1120px] items-center justify-between gap-2 px-4 sm:px-6">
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
          </div>
          <div className="flex items-center gap-2">
            <span
              role="note"
              className="hidden items-center rounded-full border border-border-soft bg-surface-alt/80 px-3 py-1 text-xs font-semibold whitespace-nowrap text-accent-warm sm:inline-flex"
            >
              {PROTOTYPE_NOTICE}
            </span>
            <Skeleton className="h-9 w-24 rounded-full" />
          </div>
        </div>
      </header>
      <main
        className="mx-auto max-w-[1120px] space-y-5 px-4 py-6 sm:px-6"
        role="status"
        aria-live="polite"
      >
        <p className="sr-only">{label}</p>

        {/* Patient / workspace header shadow card */}
        <div className="paper-card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-10 w-16 rounded-full" />
            <Skeleton className="h-7 w-36 rounded-full" />
            <Skeleton className="h-7 w-44 rounded-full" />
          </div>
          <Skeleton className="h-9 w-64 max-w-full rounded-[10px]" />
          <Skeleton className="h-4 w-80 max-w-full rounded-[8px]" />
        </div>

        {/* Section tab strip shadow */}
        <div className="flex flex-wrap gap-2 rounded-[18px] border border-border-soft bg-surface p-1.5">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-28 rounded-[14px]" />
          ))}
        </div>

        {/* KPI / summary row shadows */}
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="paper-card space-y-3 p-4">
              <Skeleton className="h-4 w-24 rounded-[8px]" />
              <Skeleton className="h-8 w-16 rounded-[10px]" />
              <Skeleton className="h-3 w-3/4 rounded-[8px]" />
            </div>
          ))}
        </div>

        {/* Main list / card shadows */}
        <div className="paper-card space-y-3 p-5">
          <Skeleton className="h-6 w-48 rounded-[8px]" />
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border-soft bg-canvas p-4"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Skeleton className="h-11 w-14 shrink-0 rounded-[12px]" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-5 w-48 max-w-full rounded-[8px]" />
                  <Skeleton className="h-3.5 w-72 max-w-full rounded-[8px]" />
                </div>
              </div>
              <Skeleton className="h-11 w-28 shrink-0 rounded-[12px]" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
