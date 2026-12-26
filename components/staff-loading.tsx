import { PrototypeBanner } from "@/components/prototype-banner";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME } from "@/lib/constants";

export function StaffLoading({ label }: { label: string }) {
  return (
    <div className="min-h-dvh bg-canvas text-ink" aria-busy="true">
      <PrototypeBanner />
      <header className="border-b-[3px] border-accent-warm bg-brand text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
          <div className="flex items-center gap-2 sm:gap-3">
            <SanjeevaniLogo variant="white" className="h-8 w-8" />
            <span className="text-lg leading-none font-bold tracking-tight sm:text-xl">{APP_NAME}</span>
          </div>
          <div className="h-7 w-24 rounded-full bg-white/20 motion-safe:animate-pulse" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6" role="status" aria-live="polite">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 rounded-[14px] border border-border bg-white p-4 motion-safe:animate-pulse"
            />
          ))}
        </div>
        <div className="h-64 rounded-[14px] border border-border bg-white motion-safe:animate-pulse" />
      </main>
    </div>
  );
}
