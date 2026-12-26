import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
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
            <div className="h-8 w-20 rounded-full border border-border bg-surface motion-safe:animate-pulse" />
          </div>
        </div>
      </header>
      <main
        className="mx-auto max-w-[1120px] space-y-5 px-4 py-6 sm:px-6"
        role="status"
        aria-live="polite"
      >
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="paper-card h-28 p-4 motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="paper-card h-64 motion-safe:animate-pulse" />
      </main>
    </div>
  );
}
