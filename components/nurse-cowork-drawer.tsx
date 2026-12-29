"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  COWORK_PROMPTS,
  type CoworkJumpSection,
  type CoworkMode,
  type CoworkPriorityItem,
  type CoworkResponse,
} from "@/lib/cowork";
import { cn } from "@/lib/utils";

interface NurseCoworkDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJumpToPatient: (admissionId: string, section: CoworkJumpSection) => void;
}

const SECTION_LABELS: Record<CoworkJumpSection, string> = {
  doses: "Open doses",
  notes: "Open vitals",
  questions: "Open questions",
  clearance: "Open clearance",
};

function severityBadgeVariant(severity: CoworkPriorityItem["severity"]) {
  if (severity === "critical") return "overdue" as const;
  if (severity === "warning") return "neutral" as const;
  return "given" as const;
}

function severityLabel(severity: CoworkPriorityItem["severity"]) {
  if (severity === "critical") return "Urgent";
  if (severity === "warning") return "Follow-up";
  return "Upcoming";
}

export function NurseCoworkDrawer({
  open,
  onOpenChange,
  onJumpToPatient,
}: NurseCoworkDrawerProps) {
  const [activeMode, setActiveMode] = useState<CoworkMode>("urgent");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CoworkResponse | null>(null);

  async function runCowork(mode: CoworkMode) {
    setActiveMode(mode);
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/nurse/cowork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const payload = (await response.json()) as CoworkResponse & { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Could not load Cowork brief.");
        return;
      }
      setResult(payload);
    } catch {
      setError("Network error while loading Cowork brief. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-[min(460px,100%)] flex-col border-l border-border bg-canvas shadow-2xl focus-visible:outline-2 focus-visible:outline-ring">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border bg-surface px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                <Dialog.Title className="font-display text-lg font-semibold text-ink">
                  Sarvam Cowork
                </Dialog.Title>
                <Badge variant="neutral" className="px-2 py-0.5 text-[11px]">
                  Read-only
                </Badge>
              </div>
              <Dialog.Description className="mt-1 text-xs text-muted-foreground">
                Deterministic ward ranking narrated by Sarvam AI. Never changes orders or doses.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Close Cowork drawer"
                className="min-h-10 min-w-10 shrink-0"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>

          {/* Prompt chips */}
          <div className="space-y-2 border-b border-border bg-surface/60 px-5 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Quick checks
            </p>
            <div className="flex flex-wrap gap-2">
              {COWORK_PROMPTS.map((prompt) => {
                const selected = activeMode === prompt.mode && result?.mode === prompt.mode;
                return (
                  <button
                    key={prompt.mode}
                    type="button"
                    disabled={loading}
                    onClick={() => void runCowork(prompt.mode)}
                    className={cn(
                      "pressable inline-flex min-h-11 items-center rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60",
                      selected
                        ? "border-primary bg-primary-soft text-brand"
                        : "prana-hover-surface border-border bg-surface text-ink",
                    )}
                  >
                    {prompt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {error ? (
              <Alert variant="destructive">
                <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {!result && !loading && !error ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface p-5 text-center">
                <Clock className="mx-auto mb-2 h-6 w-6 text-muted-foreground" aria-hidden="true" />
                <p className="text-sm font-medium text-ink">Choose a quick check above</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ranks live overdue doses, urgent family questions, held/missed doses, and stale guides.
                </p>
              </div>
            ) : null}

            {loading ? (
              <div className="space-y-3" role="status" aria-live="polite">
                <div className="h-20 animate-pulse rounded-2xl border border-border bg-surface" />
                <div className="h-16 animate-pulse rounded-2xl border border-border bg-surface" />
                <div className="h-16 animate-pulse rounded-2xl border border-border bg-surface" />
                <p className="text-center text-xs text-muted-foreground">
                  Ranking live ward status...
                </p>
              </div>
            ) : null}

            {result && !loading ? (
              <>
                {result.aiError ? (
                  <Alert>
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    <AlertDescription>{result.aiError}</AlertDescription>
                  </Alert>
                ) : null}

                <section
                  aria-label="Shift summary"
                  className="rounded-2xl border border-border bg-surface p-4"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {result.aiUsed ? "Sarvam summary" : "Deterministic summary"}
                    </span>
                    <button
                      type="button"
                      onClick={() => void runCowork(result.mode)}
                      className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold text-brand hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Refresh
                    </button>
                  </div>
                  <p className="text-sm leading-relaxed text-ink">{result.summary}</p>
                </section>

                <section aria-label="Priority ranked beds" className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Priority order ({result.items.length})
                    </h2>
                    <span className="text-[11px] text-muted-foreground">
                      {result.totals.admittedBeds} beds admitted
                    </span>
                  </div>

                  {result.items.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted-foreground">
                      All admitted beds are clear. No urgent escalations, overdue doses, or stale guides.
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {result.items.map((item, idx) => (
                        <li
                          key={item.admissionId}
                          className={cn(
                            "rounded-2xl border bg-surface p-3.5",
                            item.severity === "critical"
                              ? "border-destructive/40"
                              : "border-border",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-muted-foreground">
                                #{idx + 1}
                              </span>
                              <span className="font-display text-base font-semibold text-ink">
                                Bed {item.bedNumber}
                              </span>
                              <Badge
                                variant={severityBadgeVariant(item.severity)}
                                className="px-2 py-0.5 text-[11px]"
                              >
                                {severityLabel(item.severity)}
                              </Badge>
                            </div>
                          </div>

                          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                            {item.reasons.map((reason) => (
                              <li key={reason}>• {reason}</li>
                            ))}
                          </ul>

                          <div className="mt-3">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                onJumpToPatient(item.admissionId, item.jumpSection);
                                onOpenChange(false);
                              }}
                              className="min-h-10 w-full justify-between"
                            >
                              <span>{SECTION_LABELS[item.jumpSection]}</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            ) : null}
          </div>

          {/* Footer */}
          <div className="border-t border-border bg-surface px-5 py-3">
            <p className="text-[11px] text-muted-foreground">
              Prototype, not for clinical use. Staff-only read view — verify at bedside before action.
            </p>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
