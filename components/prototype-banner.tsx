import { PROTOTYPE_NOTICE } from "@/lib/constants";

export function PrototypeBanner() {
  return (
    <div
      role="note"
      className="border-b border-warn-border bg-warn-surface px-4 pt-[calc(0.375rem+env(safe-area-inset-top,0px))] pb-1.5 text-center text-xs font-medium text-warn-ink"
    >
      {PROTOTYPE_NOTICE}
    </div>
  );
}
