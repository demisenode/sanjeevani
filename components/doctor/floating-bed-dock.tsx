"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Mic } from "lucide-react";
import { PRANA_SPRING } from "@/components/motion-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface DockBedItem {
  id: string;
  bedNumber: string;
  shortName: string;
  hasAllergy: boolean;
  activeOrderCount: number;
}

interface FloatingBedDockProps {
  beds: DockBedItem[];
  activeBedId: string;
  leftHand: boolean;
  primaryLabel: string;
  primaryDisabled: boolean;
  submitting: boolean;
  onSelectBed: (bedId: string) => void;
  onPrevBed: () => void;
  onNextBed: () => void;
  onSpeak: () => void;
  onPrimaryAction: () => void;
}

export function FloatingBedDock({
  beds,
  activeBedId,
  leftHand,
  primaryLabel,
  primaryDisabled,
  submitting,
  onSelectBed,
  onPrevBed,
  onNextBed,
  onSpeak,
  onPrimaryAction,
}: FloatingBedDockProps) {
  const dockRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;

    const writeHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty("--dock-height", `${h}px`);
      }
    };

    writeHeight();
    const observer = new ResizeObserver(writeHeight);
    observer.observe(el);
    window.addEventListener("orientationchange", writeHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener("orientationchange", writeHeight);
    };
  }, [beds.length, leftHand, primaryLabel]);

  return (
    <>
      <div className="dock-scrim" aria-hidden="true" />
      <nav
        ref={dockRef}
        id="bottom-dock"
        aria-label="Bed switcher and primary order actions"
        className={cn(
          "fixed bottom-[calc(16px+env(safe-area-inset-bottom,0px))] left-1/2 z-40 flex w-[min(1096px,calc(100%-24px))] -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-[26px] border border-border bg-surface/92 px-3 py-2.5 shadow-[0_12px_34px_rgba(22,36,30,0.14),0_2px_6px_rgba(22,36,30,0.06)] backdrop-blur-[18px] backdrop-saturate-[150%] md:flex-nowrap md:rounded-full",
          leftHand && "md:flex-row-reverse",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onPrevBed}
            aria-label="Previous bed"
            className="h-[46px] w-[46px] shrink-0 border-border bg-surface text-ink"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Button>

          <div
            className="flex min-w-0 flex-1 touch-pan-x items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="list"
            aria-label="Admitted beds"
          >
            {beds.map((bed) => {
              const active = bed.id === activeBedId;
              return (
                <button
                  key={bed.id}
                  type="button"
                  role="listitem"
                  aria-current={active ? "true" : undefined}
                  aria-label={`Bed ${bed.bedNumber} ${bed.shortName}${bed.hasAllergy ? ", recorded allergy" : ""}`}
                  onClick={() => onSelectBed(bed.id)}
                  className={cn(
                    "pressable relative inline-flex min-h-[46px] shrink-0 items-center gap-2 rounded-full border px-3.5 font-mono text-sm font-semibold whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "border-transparent text-white"
                      : "prana-hover-surface border-transparent text-muted-foreground",
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="doctor-active-bed-pill"
                      transition={PRANA_SPRING}
                      className="absolute inset-0 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    <span
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        bed.hasAllergy
                          ? active
                            ? "bg-danger-bg"
                            : "bg-danger-solid"
                          : bed.activeOrderCount > 0
                            ? active
                              ? "bg-success-bg"
                              : "bg-success-solid"
                            : active
                              ? "bg-white/60"
                              : "bg-border",
                      )}
                      aria-hidden="true"
                    />
                    <span>{bed.bedNumber}</span>
                    <span className="hidden font-sans text-sm font-semibold lg:inline">
                      {bed.shortName}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={onNextBed}
            aria-label="Next bed"
            className="h-[46px] w-[46px] shrink-0 border-border bg-surface text-ink"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>

        <div
          className={cn(
            "flex w-full shrink-0 items-center justify-between gap-2 md:w-auto",
            leftHand && "flex-row-reverse md:flex-row-reverse",
          )}
        >
          <Button
            type="button"
            variant="outline"
            onClick={onSpeak}
            className="min-h-[50px] flex-1 border-border bg-surface px-4 text-sm font-bold text-ink md:flex-none"
          >
            <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>Speak</span>
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={primaryDisabled || submitting}
            onClick={onPrimaryAction}
            className="min-h-[52px] flex-[1.5] px-5 text-sm font-bold md:flex-none md:text-base"
          >
            {submitting ? "Saving..." : primaryLabel}
          </Button>
        </div>
      </nav>
    </>
  );
}
