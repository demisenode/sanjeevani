import { cn } from "@/lib/utils";

export type MedallionTone = "ready" | "waiting" | "given" | "overdue";

const TONE_CLASSES: Record<MedallionTone, string> = {
  ready: "bg-info-bg text-info-ink",
  waiting: "bg-warn-bg text-warn-ink",
  given: "bg-success-bg text-success-ink",
  overdue: "bg-danger-bg text-danger-ink",
};

interface MedallionProps {
  label: string;
  tone: MedallionTone;
  className?: string;
}

/** Soft rounded bed-number medallion (replaces thick vertical card edge stripes). */
export function Medallion({ label, tone, className }: MedallionProps) {
  return (
    <span
      className={cn(
        "inline-flex h-[42px] min-w-[54px] shrink-0 items-center justify-center rounded-[12px] px-3 font-mono text-base leading-none font-semibold tabular-nums",
        TONE_CLASSES[tone],
        className,
      )}
    >
      {label}
    </span>
  );
}
