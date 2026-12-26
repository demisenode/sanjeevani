"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { ClipboardList, Loader2, Mic, Square, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAudioRecorder } from "@/components/use-audio-recorder";
import {
  MAX_RECORDING_SECONDS,
  type ExtractedOrder,
  type FrequencyPresetKey,
} from "@/lib/sarvam/order-extract";

export interface VoiceDraftResult {
  draft: ExtractedOrder;
  appliedPreset: FrequencyPresetKey | null;
  transcript: string;
}

interface VoiceOrderDictationProps {
  admissionId: string;
  bedNumber?: string;
  patientName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onDraftReady: (result: VoiceDraftResult) => void;
  disabled?: boolean;
}

export function VoiceOrderDictation({
  admissionId,
  bedNumber,
  patientName,
  open: controlledOpen,
  onOpenChange,
  onDraftReady,
  disabled = false,
}: VoiceOrderDictationProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };

  const [phase, setPhase] = useState<"idle" | "transcribing" | "extracting">("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function extractFromTranscript(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Speak or type an order transcript first.");
      return;
    }
    setError(null);
    setPhase("extracting");
    try {
      const response = await fetch("/api/orders/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionId, transcript: trimmed }),
      });
      const payload = (await response.json()) as {
        draft?: ExtractedOrder;
        appliedPreset?: FrequencyPresetKey | null;
        error?: string;
      };
      if (!response.ok || !payload.draft) {
        setError(
          payload.error ?? "Could not extract order fields. Fill the form manually.",
        );
        return;
      }
      onDraftReady({
        draft: payload.draft,
        appliedPreset: payload.appliedPreset ?? null,
        transcript: trimmed,
      });
      setOpen(false);
    } catch {
      setError("Network error while extracting draft. Fill the form manually.");
    } finally {
      setPhase("idle");
    }
  }

  async function transcribeBlob(blob: Blob, mimeType: string, ext: string) {
    setPhase("transcribing");
    setError(null);
    try {
      const formData = new FormData();
      formData.append(
        "audio",
        new File([blob], `dictation.${ext}`, { type: mimeType || "audio/webm" }),
      );
      formData.append("admissionId", admissionId);
      formData.append("mode", "codemix");

      const response = await fetch("/api/sarvam/transcribe", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as {
        transcript?: string;
        error?: string;
      };
      if (!response.ok || !payload.transcript) {
        setError(
          payload.error ?? "Transcription failed. Type the order manually below.",
        );
        setPhase("idle");
        return;
      }
      setTranscript(payload.transcript);
      await extractFromTranscript(payload.transcript);
    } catch {
      setError("Network error during transcription. Type the order manually below.");
      setPhase("idle");
    }
  }

  const {
    recording,
    elapsedSeconds,
    start: startRecorder,
    stop: stopRecording,
    cancel: cancelRecording,
  } = useAudioRecorder({
    maxSeconds: MAX_RECORDING_SECONDS,
    unsupportedMessage:
      "Microphone is not supported on this browser. Type the order manually below.",
    permissionErrorMessage:
      "Microphone access was blocked or unavailable. Allow mic permission or type manually below.",
    emptyRecordingMessage:
      "No audio was captured. Speak closer to the mic or type the order manually below.",
    onComplete: ({ blob, mimeType, extension }) => {
      void transcribeBlob(blob, mimeType, extension);
    },
    onError: (message) => {
      setError(message);
    },
  });

  function startRecording() {
    setError(null);
    void startRecorder();
  }

  function handleDialogOpenChange(next: boolean) {
    if (!next && recording) {
      cancelRecording();
    }
    setOpen(next);
  }

  const busy = phase !== "idle";
  const eqState = recording ? "recording" : busy ? "processing" : "idle";

  return (
    <Dialog.Root open={open} onOpenChange={handleDialogOpenChange}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border-soft bg-canvas px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-brand">
            <span className="prana-eq" data-state={eqState} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">Voice order dictation</p>
            <p className="text-xs text-muted-foreground">
              Saaras v4 + Sarvam 105B · Always creates a draft for review
            </p>
          </div>
        </div>

        <Dialog.Trigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="min-h-12 bg-surface px-5"
          >
            <Mic className="h-[18px] w-[18px]" aria-hidden="true" />
            <span>{recording ? `Recording (${elapsedSeconds}s)` : "Speak order"}</span>
          </Button>
        </Dialog.Trigger>
      </div>

      <Dialog.Portal>
        <Dialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/40" />
        <Dialog.Content className="sheet-motion prana-shadow-sheet fixed bottom-0 left-1/2 z-50 w-[min(740px,100%)] -translate-x-1/2 rounded-t-[28px] border-t border-border bg-surface px-6 pt-3 pb-[calc(28px+env(safe-area-inset-bottom,0px))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <div className="mx-auto mb-4 h-1.5 w-11 rounded-full bg-border" aria-hidden="true" />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {bedNumber ? (
                <p className="font-mono text-xs font-semibold text-brand">
                  Bed {bedNumber}
                  {patientName ? ` · ${patientName}` : ""}
                </p>
              ) : null}
              <Dialog.Title className="font-display text-2xl font-semibold tracking-[-0.02em] text-ink">
                Dictate order by voice
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-muted-foreground">
                Speak up to {MAX_RECORDING_SECONDS} s in English or Hinglish. Review extracted
                fields before saving.
              </Dialog.Description>
            </div>

            <Dialog.Close asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 shrink-0"
              >
                Close
              </Button>
            </Dialog.Close>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-border-soft bg-canvas p-4">
            <div className="flex items-center gap-3 text-brand">
              <span className="prana-eq" data-state={eqState} aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              <span className="text-sm font-semibold text-ink tabular-nums">
                {recording
                  ? `Listening… ${elapsedSeconds}s / ${MAX_RECORDING_SECONDS}s`
                  : phase === "transcribing"
                    ? "Transcribing audio with Saaras v4…"
                    : phase === "extracting"
                      ? "Extracting draft fields…"
                      : "Ready to record"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {!recording ? (
                <Button type="button" disabled={busy} onClick={startRecording} size="lg">
                  {busy ? (
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Mic className="h-5 w-5" aria-hidden="true" />
                  )}
                  {busy ? "Processing..." : "Start recording"}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={stopRecording}
                    size="lg"
                    className="tabular-nums"
                  >
                    <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    Stop ({elapsedSeconds}s)
                  </Button>
                  <Button type="button" variant="outline" onClick={cancelRecording}>
                    <X className="h-4 w-4" aria-hidden="true" />
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`voice-transcript-${admissionId}`}
                className="text-sm font-semibold text-muted-foreground"
              >
                Transcript or manual text fallback
              </label>
              <Badge variant="neutral">English / Hinglish</Badge>
            </div>
            <Textarea
              id={`voice-transcript-${admissionId}`}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={2}
              placeholder="e.g. Paracetamol 500 mg oral twice a day after food for 5 days"
              className="min-h-[76px]"
            />
          </div>

          {error ? (
            <Alert variant="destructive" className="mt-4">
              <AlertTitle className="text-sm font-bold">
                Voice extraction unavailable — manual entry still works
              </AlertTitle>
              <AlertDescription className="text-sm">{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              disabled={busy || recording || !transcript.trim()}
              onClick={() => setTranscript("")}
            >
              Clear
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={busy || recording || !transcript.trim()}
              onClick={() => void extractFromTranscript(transcript)}
            >
              {phase === "extracting" ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <ClipboardList className="h-5 w-5" aria-hidden="true" />
              )}
              Fill order fields
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
