import { PrototypeBanner } from "@/components/prototype-banner";
import { SanjeevaniLogo } from "@/components/sanjeevani-logo";
import { APP_NAME } from "@/lib/constants";

export function StaffLoading({ label }: { label: string }) {
  return (
    <div className="min-h-screen bg-[#EEF2F6] text-[#0F172A]" aria-busy="true">
      <PrototypeBanner />
      <header className="border-b-[3px] border-[#F59E0B] bg-[#0F3D6E] text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <SanjeevaniLogo variant="white" className="h-8 w-8" />
            <span className="text-xl leading-none font-bold tracking-tight">{APP_NAME}</span>
          </div>
          <div className="h-7 w-24 animate-pulse rounded-full bg-white/20" />
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6" role="status" aria-live="polite">
        <p className="text-sm font-medium text-[#475569]">{label}</p>
        <div className="grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-[#CBD5E1] bg-white p-4"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-2xl border border-[#CBD5E1] bg-white" />
      </main>
    </div>
  );
}
