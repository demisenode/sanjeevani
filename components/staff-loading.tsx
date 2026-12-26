import { PrototypeBanner } from "@/components/prototype-banner";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME } from "@/lib/constants";

export function StaffLoading({ label }: { label: string }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink" aria-busy="true">
      <PrototypeBanner />
      <header className="border-b border-border-soft bg-canvas/95">
        <div className="mx-auto flex h-[60px] max-w-[1120px] items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <SanjeevaniLogo variant="tulsi" className="h-7 w-7" />
            <span className="font-display text-xl leading-none font-bold tracking-[-0.02em] text-brand sm:text-2xl">
              {APP_NAME}
            </span>
          </div>
          <div className="h-8 w-24 rounded-full border border-border bg-surface motion-safe:animate-pulse" />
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
