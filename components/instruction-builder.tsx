"use client";

import { useState } from "react";
import { Select } from "radix-ui";
import { toast } from "sonner";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  LANGUAGE_LABELS,
  type SupportedLanguage,
} from "@/lib/constants";
import type { TranslationMode } from "@/lib/instructions";
import type { SafetyGateResult } from "@/lib/safety-gate";
import { supportedTemplateLanguages } from "@/lib/templates";

const AVAILABLE_INSTRUCTION_LANGUAGES = supportedTemplateLanguages();

interface DraftResponse {
  id: string;
  version: number;
  language: SupportedLanguage;
  sourceEn: string;
  translated: string;
  backTranslation: string;
  audioUrl: string | null;
  checks: SafetyGateResult;
  status: string;
  audioCacheHit: boolean;
  demoTampered: boolean;
  translationMode?: TranslationMode;
}

interface InstructionBuilderProps {
  patientId: string;
  bedNumber: string;
  preferredLanguage: string;
  activeOrderCount: number;
  demoMode: boolean;
}

export function InstructionBuilder({
  patientId,
  bedNumber,
  preferredLanguage,
  activeOrderCount,
  demoMode,
}: InstructionBuilderProps) {
  const preferredIsSupported = (AVAILABLE_INSTRUCTION_LANGUAGES as readonly string[]).includes(
    preferredLanguage,
  );
  const defaultLang = preferredIsSupported
    ? (preferredLanguage as SupportedLanguage)
    : (AVAILABLE_INSTRUCTION_LANGUAGES[0] ?? "hi-IN");

  const [language, setLanguage] = useState<SupportedLanguage>(defaultLang);
  const [translationMode, setTranslationMode] = useState<TranslationMode>("formal");
  const [adviceEn, setAdviceEn] = useState("");
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [draft, setDraft] = useState<DraftResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);

  function clearStaleDraft() {
    setDraft(null);
    setPublishedAt(null);
    setError(null);
  }

  async function buildDraft(demoTamper: boolean, modeOverride?: TranslationMode) {
    const modeToUse = modeOverride ?? translationMode;
    if (modeOverride) setTranslationMode(modeOverride);
    setError(null);
    setDraft(null);
    setPublishedAt(null);
    setLoading(true);
    try {
      const response = await fetch("/api/instructions/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          language,
          adviceEn,
          translationMode: modeToUse,
          demoTamper,
        }),
      });
      const payload = (await response.json()) as Partial<DraftResponse> & { error?: string };
      if (!response.ok || !payload.id || !payload.checks) {
        const msg = payload.error ?? "Could not build instruction draft.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setDraft(payload as DraftResponse);
      if (payload.checks.ok) {
        toast.success(`Draft v${payload.version ?? "?"} passed the safety gate.`);
      } else {
        toast.error("Safety gate blocked this draft. Review the mismatches below.");
      }
    } catch {
      const msg = "Network error while building instruction draft.";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function publishDraft() {
    if (!draft) return;
    setError(null);
    setPublishing(true);
    try {
      const response = await fetch("/api/instructions/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draft.id }),
      });
      const payload = (await response.json()) as {
        status?: string;
        approvedAt?: string;
        error?: string;
      };
      if (!response.ok) {
        const msg = payload.error ?? "Could not publish instruction.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setDraft((prev) => (prev ? { ...prev, status: payload.status ?? "approved" } : null));
      setPublishedAt(payload.approvedAt ?? new Date().toISOString());
      toast.success(
        `Approved and published Bed ${bedNumber} guide (${LANGUAGE_LABELS[draft.language]}).`,
      );
    } catch {
      const msg = "Network error while publishing instruction.";
      setError(msg);
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  }

  const canPublish =
    draft !== null && draft.checks.ok && draft.status === "draft" && !publishedAt;

  return (
    <Card className="border-border">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="text-lg">
              Family bedside guide &amp; safety gate — Bed {bedNumber}
            </CardTitle>
            <CardDescription className="mt-1">
              Drug names, doses, routes, times, and days come only from fixed templates. Only extra
              English advice is translated by Mayura. All 11 supported languages now have fixed
              templates (non-English drafts remain pending native-speaker review).
            </CardDescription>
          </div>
          {draft ? (
            <Badge
              variant={draft.status === "approved" ? "given" : draft.checks.ok ? "dispensed" : "overdue"}
              className="gap-1.5 px-3 py-1"
            >
              {draft.status === "approved" ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Approved v{draft.version}
                </>
              ) : draft.checks.ok ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Safety gate passed
                </>
              ) : (
                <>
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Safety gate blocked
                </>
              )}
            </Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="instructionLang" className="text-sm font-semibold">
              Family language
            </Label>
            <Select.Root
              value={language}
              onValueChange={(value) => {
                setLanguage(value as SupportedLanguage);
                clearStaleDraft();
              }}
            >
              <Select.Trigger
                id="instructionLang"
                className="pressable flex min-h-[52px] w-full items-center justify-between gap-2 rounded-[10px] border border-border bg-white px-3 text-left text-base text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
              >
                <Select.Value />
                <Select.Icon>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Content
                  position="popper"
                  sideOffset={4}
                  className="select-motion z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-border bg-white shadow-lg"
                >
                  <Select.Viewport className="p-1">
                    {AVAILABLE_INSTRUCTION_LANGUAGES.map((code) => (
                      <Select.Item
                        key={code}
                        value={code}
                        className="relative flex min-h-11 cursor-pointer items-center rounded-[8px] py-2 pr-3 pl-9 text-base text-ink outline-none select-none data-[highlighted]:bg-primary-soft"
                      >
                        <Select.ItemIndicator className="absolute left-3 inline-flex items-center text-primary">
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </Select.ItemIndicator>
                        <Select.ItemText>
                          {LANGUAGE_LABELS[code]} ({code})
                        </Select.ItemText>
                      </Select.Item>
                    ))}
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
            {!preferredIsSupported ? (
              <p className="text-xs font-medium text-warn-ink">
                Preferred language{" "}
                {LANGUAGE_LABELS[preferredLanguage as SupportedLanguage] ?? preferredLanguage} is
                not in the supported list. Choose a language from the list above.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adviceEn" className="text-sm font-semibold">
              Optional care advice (English — translated by Mayura)
            </Label>
            <Textarea
              id="adviceEn"
              rows={2}
              value={adviceEn}
              onChange={(e) => {
                setAdviceEn(e.target.value);
                clearStaleDraft();
              }}
              placeholder="e.g. Give plenty of warm water. Do not skip doses."
              className="min-h-[52px] rounded-[10px] border-border bg-white text-base text-ink"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="translationMode" className="text-sm font-semibold">
              Translation mode (Mayura)
            </Label>
            <Select.Root
              value={translationMode}
              onValueChange={(value) => {
                setTranslationMode(value as TranslationMode);
                clearStaleDraft();
              }}
            >
              <Select.Trigger
                id="translationMode"
                className="pressable flex min-h-[52px] w-full items-center justify-between gap-2 rounded-[10px] border border-border bg-white px-3 text-left text-base text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
              >
                <Select.Value />
                <Select.Icon>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </Select.Icon>
              </Select.Trigger>
              <Select.Portal>
                <Select.Content
                  position="popper"
                  sideOffset={4}
                  className="select-motion z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-border bg-white shadow-lg"
                >
                  <Select.Viewport className="p-1">
                    <Select.Item
                      value="formal"
                      className="relative flex min-h-11 cursor-pointer items-center rounded-[8px] py-2 pr-3 pl-9 text-base text-ink outline-none select-none data-[highlighted]:bg-primary-soft"
                    >
                      <Select.ItemIndicator className="absolute left-3 inline-flex items-center text-primary">
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </Select.ItemIndicator>
                      <Select.ItemText>Formal (strict wording)</Select.ItemText>
                    </Select.Item>
                    <Select.Item
                      value="modern-colloquial"
                      className="relative flex min-h-11 cursor-pointer items-center rounded-[8px] py-2 pr-3 pl-9 text-base text-ink outline-none select-none data-[highlighted]:bg-primary-soft"
                    >
                      <Select.ItemIndicator className="absolute left-3 inline-flex items-center text-primary">
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </Select.ItemIndicator>
                      <Select.ItemText>Modern colloquial (simpler spoken)</Select.ItemText>
                    </Select.Item>
                  </Select.Viewport>
                </Select.Content>
              </Select.Portal>
            </Select.Root>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={loading || activeOrderCount === 0}
            onClick={() => void buildDraft(false)}
            className="h-[52px] gap-2 rounded-[10px] bg-primary px-6 text-base font-semibold text-white hover:bg-primary-hover"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            )}
            {loading ? "Generating & checking..." : "Build safety-checked draft"}
          </Button>

          {demoMode ? (
            <Button
              type="button"
              variant="outline"
              disabled={loading || activeOrderCount === 0}
              onClick={() => void buildDraft(true)}
              className="h-[52px] gap-2 rounded-[10px] border-accent-warm bg-warn-bg px-5 text-sm font-semibold text-warn-ink hover:bg-warn-border"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Demo: alter one number (test block)
            </Button>
          ) : null}

          {activeOrderCount === 0 ? (
            <span className="text-sm text-muted-foreground">
              Add an active order above first.
            </span>
          ) : null}
        </div>

        {error ? (
          <Alert className="border-danger-border bg-danger-bg text-danger-ink">
            <AlertOctagon className="h-4 w-4 text-danger-ink" aria-hidden="true" />
            <AlertDescription className="font-medium text-danger-ink">{error}</AlertDescription>
          </Alert>
        ) : null}

        {draft ? (
          <div className="enter-rise space-y-4 rounded-[14px] border border-border bg-primary-soft p-4">
            {!draft.checks.ok ? (
              <Alert className="border-danger-solid bg-danger-bg text-danger-ink">
                <ShieldAlert className="h-5 w-5 text-danger-ink" aria-hidden="true" />
                <AlertTitle className="font-bold text-danger-ink">
                  Publishing BLOCKED by safety gate
                  {draft.demoTampered ? " (demo tamper applied)" : ""}
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-sm text-danger-ink">
                  {draft.checks.missingNumbers.length > 0 ? (
                    <p>Missing numbers: {draft.checks.missingNumbers.join(", ")}</p>
                  ) : null}
                  {draft.checks.extraNumbers.length > 0 ? (
                    <p>Extra / altered numbers: {draft.checks.extraNumbers.join(", ")}</p>
                  ) : null}
                  {draft.checks.missingDrugs.length > 0 ? (
                    <p>Missing drug names: {draft.checks.missingDrugs.join(", ")}</p>
                  ) : null}
                  {!draft.demoTampered && language !== "en-IN" ? (
                    <div className="pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={loading}
                        onClick={() =>
                          void buildDraft(
                            false,
                            (draft.translationMode ?? translationMode) === "formal"
                              ? "modern-colloquial"
                              : "formal",
                          )
                        }
                        className="pressable min-h-12 gap-1.5 border-danger-solid bg-white text-sm font-semibold text-danger-ink hover:bg-danger-bg"
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Retry with{" "}
                        {(draft.translationMode ?? translationMode) === "formal"
                          ? "modern-colloquial"
                          : "formal"}{" "}
                        mode
                      </Button>
                    </div>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : (
              <Alert className="border-success-solid bg-success-bg text-success-ink">
                <ShieldCheck className="h-5 w-5 text-success-ink" aria-hidden="true" />
                <AlertTitle className="font-bold text-success-ink">
                  All numbers and drug names match source
                </AlertTitle>
                <AlertDescription className="text-sm text-success-ink">
                  Compare English source with back-translation and listen to the audio before approving.
                </AlertDescription>
              </Alert>
            )}

            {draft.checks.negationsInSource.length > 0 ||
            draft.checks.negationsInBackTranslation.length > 0 ? (
              <Alert className="border-accent-warm bg-warn-bg text-warn-ink">
                <AlertTriangle className="h-4 w-4 text-warn-ink" aria-hidden="true" />
                <AlertTitle className="text-sm font-bold text-warn-ink">
                  Negations detected — check meaning carefully
                </AlertTitle>
                <AlertDescription className="text-sm text-warn-ink">
                  Source:{" "}
                  {draft.checks.negationsInSource.length > 0
                    ? draft.checks.negationsInSource.join(", ")
                    : "none"}{" "}
                  · Back-translation:{" "}
                  {draft.checks.negationsInBackTranslation.length > 0
                    ? draft.checks.negationsInBackTranslation.join(", ")
                    : "none"}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-[10px] border border-border bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  English source
                </p>
                <p className="mt-1.5 text-sm whitespace-pre-line [overflow-wrap:anywhere] text-ink">
                  {draft.sourceEn}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Translated ({LANGUAGE_LABELS[draft.language]})
                </p>
                <p className="mt-1.5 text-sm whitespace-pre-line [overflow-wrap:anywhere] text-ink">
                  {draft.translated}
                </p>
              </div>
              <div className="rounded-[10px] border border-border bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  Back-translation (English)
                </p>
                <p className="mt-1.5 text-sm whitespace-pre-line [overflow-wrap:anywhere] text-ink">
                  {draft.backTranslation}
                </p>
              </div>
            </div>

            {draft.audioUrl ? (
              <div className="space-y-2 rounded-[10px] border border-border bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Bulbul v4 Flash preview (pace 0.85)
                  </span>
                  <Badge variant="neutral" className="text-xs">
                    {draft.audioCacheHit ? "SHA-256 cache hit" : "Synthesized fresh"}
                  </Badge>
                </div>
                <audio controls preload="metadata" src={draft.audioUrl} className="w-full" />
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                disabled={!canPublish || publishing}
                onClick={() => void publishDraft()}
                className="h-[52px] gap-2 bg-success-solid px-6 text-base font-semibold text-white hover:bg-success-hover disabled:bg-border disabled:text-muted-foreground"
              >
                {publishing ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                )}
                {publishedAt
                  ? "Approved & published"
                  : publishing
                    ? "Publishing..."
                    : "Approve & publish to family guide"}
              </Button>
              {publishedAt ? (
                <span className="text-sm font-medium text-success-ink">
                  Approved for Bed {bedNumber} ({LANGUAGE_LABELS[draft.language]}).
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
