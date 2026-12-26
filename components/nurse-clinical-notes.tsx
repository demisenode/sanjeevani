"use client";

import { memo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Activity, AlertTriangle, CheckCircle2, ClipboardList, Loader2, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createClinicalNoteSchema,
  type ClinicalNoteFeedback,
  type CreateClinicalNoteInput,
} from "@/lib/clinical-notes";
import { formatDateTimeIST } from "@/lib/orders";

export interface NurseClinicalNote {
  id: string;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse: number | null;
  temp_c: number | string | null;
  spo2: number | null;
  note_text: string | null;
  ai_feedback?: ClinicalNoteFeedback | null;
  ai_feedback_at?: string | null;
  created_at: string;
  author_name: string;
}

interface NurseClinicalNotesProps {
  patient: {
    id: string;
    bed_number: string;
    full_name: string;
  };
  notes: NurseClinicalNote[] | null;
}

function parseOptionalNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : Number(trimmed);
}

function parseOptionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function formatTemp(value: number | string | null): string | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return String(value);
  return `${parsed.toFixed(1)} °C`;
}

function NurseClinicalNotesInner({ patient, notes }: NurseClinicalNotesProps) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [draftFeedback, setDraftFeedback] = useState<ClinicalNoteFeedback | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [reviewingNoteId, setReviewingNoteId] = useState<string | null>(null);
  const [extraNotes, setExtraNotes] = useState<NurseClinicalNote[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [onlyWithNotes, setOnlyWithNotes] = useState(false);
  const [feedbackByNoteId, setFeedbackByNoteId] = useState<Record<string, ClinicalNoteFeedback>>({});

  const effectiveCursor =
    extraNotes.length > 0
      ? nextCursor
      : notes && notes.length >= 10
        ? (notes[notes.length - 1]?.created_at ?? null)
        : null;

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateClinicalNoteInput>({
    resolver: zodResolver(createClinicalNoteSchema),
    defaultValues: {
      admissionId: patient.id,
      bpSystolic: null,
      bpDiastolic: null,
      pulse: null,
      tempC: null,
      spo2: null,
      noteText: null,
    },
  });

  const firstError =
    errors.bpSystolic?.message ??
    errors.bpDiastolic?.message ??
    errors.pulse?.message ??
    errors.tempC?.message ??
    errors.spo2?.message ??
    errors.noteText?.message ??
    errors.admissionId?.message ??
    null;

  async function onSubmit(values: CreateClinicalNoteInput) {
    try {
      const response = await fetch("/api/clinical-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          aiFeedback: draftFeedback ?? null,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        toast.error(data.error ?? "Could not save vitals and handoff note.");
        return;
      }
      toast.success(`Saved vitals / handoff note for Bed ${patient.bed_number}.`);
      setDraftFeedback(null);
      reset({
        admissionId: patient.id,
        bpSystolic: null,
        bpDiastolic: null,
        pulse: null,
        tempC: null,
        spo2: null,
        noteText: null,
      });
      router.refresh();
    } catch {
      toast.error("Network error while saving vitals and handoff note.");
    }
  }

  async function handleGetDraftFeedback() {
    const values = getValues();
    setFeedbackLoading(true);
    try {
      const response = await fetch("/api/clinical-notes/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionId: patient.id,
          bpSystolic: values.bpSystolic ?? null,
          bpDiastolic: values.bpDiastolic ?? null,
          pulse: values.pulse ?? null,
          tempC: values.tempC ?? null,
          spo2: values.spo2 ?? null,
          noteText: values.noteText ?? null,
        }),
      });
      const data = (await response.json()) as {
        feedback?: ClinicalNoteFeedback;
        error?: string;
      };
      if (!response.ok || !data.feedback) {
        toast.error(data.error ?? "Could not generate AI feedback.");
        return;
      }
      setDraftFeedback(data.feedback);
    } catch {
      toast.error("Network error while requesting AI feedback.");
    } finally {
      setFeedbackLoading(false);
    }
  }

  async function handleReviewSavedNote(note: NurseClinicalNote) {
    setReviewingNoteId(note.id);
    try {
      const tempNum =
        note.temp_c === null
          ? null
          : typeof note.temp_c === "number"
            ? note.temp_c
            : Number(note.temp_c);
      const response = await fetch("/api/clinical-notes/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionId: patient.id,
          noteId: note.id,
          bpSystolic: note.bp_systolic,
          bpDiastolic: note.bp_diastolic,
          pulse: note.pulse,
          tempC: Number.isFinite(tempNum) ? tempNum : null,
          spo2: note.spo2,
          noteText: note.note_text,
        }),
      });
      const data = (await response.json()) as {
        feedback?: ClinicalNoteFeedback;
        error?: string;
      };
      if (!response.ok || !data.feedback) {
        toast.error(data.error ?? "Could not review note.");
        return;
      }
      setFeedbackByNoteId((prev) => ({ ...prev, [note.id]: data.feedback! }));
      toast.success("AI feedback saved to note history.");
    } catch {
      toast.error("Network error while reviewing note.");
    } finally {
      setReviewingNoteId(null);
    }
  }

  async function handleLoadMore() {
    if (!effectiveCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        admissionId: patient.id,
        limit: "10",
        cursor: effectiveCursor,
      });
      if (onlyWithNotes) params.set("onlyWithNotes", "true");
      const response = await fetch(`/api/clinical-notes?${params.toString()}`);
      const data = (await response.json()) as {
        notes?: NurseClinicalNote[];
        nextCursor?: string | null;
        error?: string;
      };
      if (!response.ok || !data.notes) {
        toast.error(data.error ?? "Could not load older notes.");
        return;
      }
      setExtraNotes((prev) => [...prev, ...data.notes!]);
      setNextCursor(data.nextCursor ?? null);
    } catch {
      toast.error("Network error while loading note history.");
    } finally {
      setLoadingMore(false);
    }
  }

  const allNotes = notes ? [...notes, ...extraNotes] : null;
  const visibleNotes = allNotes
    ? onlyWithNotes
      ? allNotes.filter((n) => Boolean(n.note_text && n.note_text.trim().length > 0))
      : allNotes
    : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-brand" aria-hidden="true" />
              Vitals &amp; handoff note — Bed {patient.bed_number}
            </CardTitle>
            <CardDescription className="mt-1">
              Record vitals and shift handoff notes for {patient.full_name}. Saved notes update
              live for staff via Realtime.
            </CardDescription>
          </div>
          {notes && <Badge variant="neutral" className="font-mono tabular-nums">{notes.length} recent</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="bpSystolic" className="text-sm font-semibold">
                BP systolic (mmHg)
              </Label>
              <Input
                id="bpSystolic"
                disabled={isSubmitting}
                type="number"
                inputMode="numeric"
                min={40}
                max={300}
                placeholder="120"
                className="h-[52px] text-base"
                aria-invalid={Boolean(errors.bpSystolic)}
                {...register("bpSystolic", { setValueAs: parseOptionalNumber })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bpDiastolic" className="text-sm font-semibold">
                BP diastolic (mmHg)
              </Label>
              <Input
                id="bpDiastolic"
                disabled={isSubmitting}
                type="number"
                inputMode="numeric"
                min={20}
                max={200}
                placeholder="80"
                className="h-[52px] text-base"
                aria-invalid={Boolean(errors.bpDiastolic)}
                {...register("bpDiastolic", { setValueAs: parseOptionalNumber })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pulse" className="text-sm font-semibold">
                Pulse (bpm)
              </Label>
              <Input
                id="pulse"
                disabled={isSubmitting}
                type="number"
                inputMode="numeric"
                min={20}
                max={250}
                placeholder="78"
                className="h-[52px] text-base"
                aria-invalid={Boolean(errors.pulse)}
                {...register("pulse", { setValueAs: parseOptionalNumber })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tempC" className="text-sm font-semibold">
                Temp (°C)
              </Label>
              <Input
                id="tempC"
                disabled={isSubmitting}
                type="number"
                inputMode="decimal"
                min={30}
                max={45}
                step={0.1}
                placeholder="37.0"
                className="h-[52px] text-base"
                aria-invalid={Boolean(errors.tempC)}
                {...register("tempC", { setValueAs: parseOptionalNumber })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spo2" className="text-sm font-semibold">
                SpO2 (%)
              </Label>
              <Input
                id="spo2"
                disabled={isSubmitting}
                type="number"
                inputMode="numeric"
                min={50}
                max={100}
                placeholder="98"
                className="h-[52px] text-base"
                aria-invalid={Boolean(errors.spo2)}
                {...register("spo2", { setValueAs: parseOptionalNumber })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="noteText" className="text-sm font-semibold">
              Handoff note
            </Label>
            <Textarea
              id="noteText"
              disabled={isSubmitting}
              rows={3}
              maxLength={2000}
              placeholder="e.g. Ate breakfast, no vomiting, mild fever since morning. Next shift: monitor temperature."
              className="min-h-[88px] rounded-[10px] border-border bg-white text-base"
              aria-invalid={Boolean(errors.noteText)}
              {...register("noteText", { setValueAs: parseOptionalText })}
            />
          </div>

          {firstError ? (
            <Alert className="border-danger-border bg-danger-bg text-danger-ink">
              <AlertDescription className="font-medium text-danger-ink">{firstError}</AlertDescription>
            </Alert>
          ) : null}

          {draftFeedback ? (
            <div className="enter-rise space-y-2 rounded-[14px] border border-info-solid/30 bg-info-bg p-4 text-sm text-ink">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-info-ink">
                  {draftFeedback.completeness === "complete" ? (
                    <CheckCircle2 className="h-4 w-4 text-success-solid" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-warn-ink" aria-hidden="true" />
                  )}
                  AI handoff review:{" "}
                  {draftFeedback.completeness === "complete"
                    ? "Complete"
                    : "Needs more detail"}
                </span>
                {draftFeedback.suggestedNote ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setValue("noteText", draftFeedback.suggestedNote, {
                        shouldValidate: true,
                        shouldDirty: true,
                      });
                    }}
                  >
                    Use suggested note
                  </Button>
                ) : null}
              </div>
              <p className="text-ink">{draftFeedback.summary}</p>
              {draftFeedback.clinicalFlags.length > 0 ? (
                <div className="space-y-1">
                  <p className="font-semibold text-danger-ink">Clinical flags:</p>
                  <ul className="list-disc pl-5 text-danger-ink">
                    {draftFeedback.clinicalFlags.map((flag) => (
                      <li key={flag}>{flag}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {draftFeedback.missingElements.length > 0 ? (
                <div className="space-y-1">
                  <p className="font-semibold text-warn-ink">Missing SBAR details:</p>
                  <ul className="list-disc pl-5 text-warn-ink">
                    {draftFeedback.missingElements.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isSubmitting || feedbackLoading}
              onClick={handleGetDraftFeedback}
              className="h-[52px] gap-2 border-border px-5 text-base font-semibold"
            >
              {feedbackLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
              )}
              {feedbackLoading ? "Reviewing..." : "Get AI feedback"}
            </Button>

            <Button
              type="submit"
              size="lg"
              disabled={isSubmitting}
              className="h-[52px] gap-2"
            >
              <Save className="h-5 w-5" aria-hidden="true" />
              {isSubmitting ? "Saving..." : "Save vitals & handoff note"}
            </Button>
          </div>
        </form>

        <div className="space-y-2.5 border-t border-border-soft pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
              <ClipboardList className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Note history for Bed {patient.bed_number}
            </h3>
            <Button
              type="button"
              variant={onlyWithNotes ? "default" : "outline"}
              size="sm"
              onClick={() => setOnlyWithNotes((prev) => !prev)}
            >
              {onlyWithNotes ? "Showing notes only" : "Notes only"}
            </Button>
          </div>
          {notes === null ? (
            <div className="space-y-2">
              <Alert className="border-danger-border bg-danger-bg text-danger-ink">
                <AlertDescription className="font-medium text-danger-ink">
                  Could not load recent notes for this bed.
                </AlertDescription>
              </Alert>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={retrying}
                onClick={() => startRetry(() => router.refresh())}
              >
                {retrying ? "Retrying..." : "Retry loading notes"}
              </Button>
            </div>
          ) : visibleNotes === null || visibleNotes.length === 0 ? (
            <p className="text-base text-muted-foreground">
              {onlyWithNotes
                ? "No handoff notes recorded yet for this bed."
                : "No vitals or handoff notes recorded yet for this bed."}
            </p>
          ) : (
            <div className="space-y-3">
              <ul className="space-y-2.5">
                {visibleNotes.map((note) => {
                  const vitalItems = [
                    note.bp_systolic !== null && note.bp_diastolic !== null
                      ? `BP ${note.bp_systolic}/${note.bp_diastolic} mmHg`
                      : null,
                    note.pulse !== null ? `Pulse ${note.pulse} bpm` : null,
                    note.temp_c !== null ? `Temp ${formatTemp(note.temp_c)}` : null,
                    note.spo2 !== null ? `SpO2 ${note.spo2}%` : null,
                  ].filter((item): item is string => item !== null);
                  const noteFeedback = feedbackByNoteId[note.id] ?? note.ai_feedback ?? null;

                  return (
                    <li
                      key={note.id}
                      className="space-y-2 rounded-[16px] border border-border-soft bg-canvas p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 text-sm font-bold [overflow-wrap:anywhere] text-ink">
                          {note.author_name}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-muted-foreground tabular-nums">
                            {formatDateTimeIST(note.created_at)} IST
                          </span>
                          {!noteFeedback ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={reviewingNoteId === note.id}
                              onClick={() => handleReviewSavedNote(note)}
                              className="min-h-9 gap-1 bg-surface px-2.5 text-xs"
                            >
                              {reviewingNoteId === note.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Sparkles className="h-3 w-3 text-brand" aria-hidden="true" />
                              )}
                              Review with AI
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      {vitalItems.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {vitalItems.map((item) => (
                            <Badge key={item} variant="dispensed" className="font-mono tabular-nums">
                              {item}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                      {note.note_text ? (
                        <p className="text-base whitespace-pre-line [overflow-wrap:anywhere] text-ink">
                          {note.note_text}
                        </p>
                      ) : null}
                      {noteFeedback ? (
                        <div className="space-y-1 rounded-lg border border-border bg-muted-surface p-3 text-xs text-muted-foreground">
                          <div className="font-semibold text-ink">
                            AI feedback:{" "}
                            {noteFeedback.completeness === "complete"
                              ? "Complete"
                              : "Needs detail"}
                          </div>
                          <p>{noteFeedback.summary}</p>
                          {noteFeedback.clinicalFlags.length > 0 ? (
                            <p className="text-danger-ink">
                              Flags: {noteFeedback.clinicalFlags.join(" • ")}
                            </p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              {effectiveCursor ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                  className="w-full"
                >
                  {loadingMore ? "Loading older notes..." : "Load older notes"}
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export const NurseClinicalNotes = memo(NurseClinicalNotesInner);
