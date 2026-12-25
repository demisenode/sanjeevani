"use client";

import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Loader2,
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
import { RotateCcw } from "lucide-react";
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

  async function buildDraft(demoTamper: boolean, modeOverride?: TranslationMode) {
    const modeToUse = modeOverride ?? translationMode;
    if (modeOverride) setTranslationMode(modeOverride);
    setError(null);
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
        setError(payload.error ?? "Could not build instruction draft.");
        return;
      }
      setDraft(payload as DraftResponse);
    } catch {
      setError("Network error while building instruction draft.");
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
        setError(payload.error ?? "Could not publish instruction.");
        return;
      }
      setDraft((prev) => (prev ? { ...prev, status: payload.status ?? "approved" } : null));
      setPublishedAt(payload.approvedAt ?? new Date().toISOString());
    } catch {
      setError("Network error while publishing instruction.");
    } finally {
      setPublishing(false);
    }
  }

  const canPublish =
    draft !== null && draft.checks.ok && draft.status === "draft" && !publishedAt;

  return (
    <Card className="border-[#CBD5E1]">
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
            <select
              id="instructionLang"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="flex h-[52px] w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-base text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5CAD]"
            >
              {AVAILABLE_INSTRUCTION_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]} ({code})
                </option>
              ))}
            </select>
            {!preferredIsSupported ? (
              <p className="text-xs font-medium text-[#92400E]">
                Preferred language{" "}
                {LANGUAGE_LABELS[preferredLanguage as SupportedLanguage] ?? preferredLanguage} has no
                fixed dose template yet. Choose a language from the list above.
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
              onChange={(e) => setAdviceEn(e.target.value)}
              placeholder="e.g. Give plenty of warm water. Do not skip doses."
              className="min-h-[52px] rounded-[10px] border-[#CBD5E1] bg-white text-base text-[#0F172A]"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="translationMode" className="text-sm font-semibold">
              Translation mode (Mayura)
            </Label>
            <select
              id="translationMode"
              value={translationMode}
              onChange={(e) => setTranslationMode(e.target.value as TranslationMode)}
              className="flex h-[52px] w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-base text-[#0F172A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5CAD]"
            >
              <option value="formal">Formal (strict wording)</option>
              <option value="modern-colloquial">Modern colloquial (simpler spoken)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            disabled={loading || activeOrderCount === 0}
            onClick={() => void buildDraft(false)}
            className="h-[52px] gap-2 rounded-[10px] bg-[#0B5CAD] px-6 text-base font-semibold text-white hover:bg-[#094A8C]"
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
              className="h-[52px] gap-2 rounded-[10px] border-[#F59E0B] bg-[#FEF3C7] px-5 text-sm font-semibold text-[#92400E] hover:bg-[#FDE68A]"
            >
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Demo: alter one number (test block)
            </Button>
          ) : null}

          {activeOrderCount === 0 ? (
            <span className="text-sm text-[#475569]">
              Add an active order above first.
            </span>
          ) : null}
        </div>

        {error ? (
          <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
            <AlertOctagon className="h-4 w-4 text-[#991B1B]" aria-hidden="true" />
            <AlertDescription className="font-medium text-[#991B1B]">{error}</AlertDescription>
          </Alert>
        ) : null}

        {draft ? (
          <div className="space-y-4 rounded-[14px] border border-[#CBD5E1] bg-[#EEF2F6] p-4">
            {!draft.checks.ok ? (
              <Alert className="border-[#B91C1C] bg-[#FEE2E2] text-[#991B1B]">
                <ShieldAlert className="h-5 w-5 text-[#991B1B]" aria-hidden="true" />
                <AlertTitle className="font-bold text-[#991B1B]">
                  Publishing BLOCKED by safety gate
                  {draft.demoTampered ? " (demo tamper applied)" : ""}
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-sm text-[#991B1B]">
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
                        className="h-10 gap-1.5 rounded-[10px] border-[#B91C1C] bg-white text-sm font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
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
              <Alert className="border-[#047857] bg-[#D1FAE5] text-[#065F46]">
                <ShieldCheck className="h-5 w-5 text-[#065F46]" aria-hidden="true" />
                <AlertTitle className="font-bold text-[#065F46]">
                  All numbers and drug names match source
                </AlertTitle>
                <AlertDescription className="text-sm text-[#065F46]">
                  Compare English source with back-translation and listen to the audio before approving.
                </AlertDescription>
              </Alert>
            )}

            {draft.checks.negationsInSource.length > 0 ||
            draft.checks.negationsInBackTranslation.length > 0 ? (
              <Alert className="border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]">
                <AlertTriangle className="h-4 w-4 text-[#92400E]" aria-hidden="true" />
                <AlertTitle className="text-sm font-bold text-[#92400E]">
                  Negations detected — check meaning carefully
                </AlertTitle>
                <AlertDescription className="text-sm text-[#92400E]">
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
              <div className="rounded-[10px] border border-[#CBD5E1] bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                  English source
                </p>
                <p className="mt-1.5 whitespace-pre-line text-sm text-[#0F172A]">
                  {draft.sourceEn}
                </p>
              </div>
              <div className="rounded-[10px] border border-[#CBD5E1] bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                  Translated ({LANGUAGE_LABELS[draft.language]})
                </p>
                <p className="mt-1.5 whitespace-pre-line text-sm text-[#0F172A]">
                  {draft.translated}
                </p>
              </div>
              <div className="rounded-[10px] border border-[#CBD5E1] bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-[#475569]">
                  Back-translation (English)
                </p>
                <p className="mt-1.5 whitespace-pre-line text-sm text-[#0F172A]">
                  {draft.backTranslation}
                </p>
              </div>
            </div>

            {draft.audioUrl ? (
              <div className="space-y-2 rounded-[10px] border border-[#CBD5E1] bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#475569]">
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
                className="h-[52px] gap-2 rounded-[10px] bg-[#047857] px-6 text-base font-semibold text-white hover:bg-[#065F46] disabled:bg-[#CBD5E1] disabled:text-[#475569]"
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
                <span className="text-sm font-medium text-[#065F46]">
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
