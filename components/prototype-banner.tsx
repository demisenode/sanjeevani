import { PROTOTYPE_NOTICE } from "@/lib/constants";

export function PrototypeBanner() {
  return (
    <div
      role="note"
      className="border-b border-border-soft bg-surface-alt/80 px-4 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] pb-1.5 text-center text-xs font-semibold text-accent-warm"
    >
      {PROTOTYPE_NOTICE}
    </div>
  );
}
