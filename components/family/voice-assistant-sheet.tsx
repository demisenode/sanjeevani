"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import {
  AlertOctagon,
  AudioLines,
  Loader2,
  Mic,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAudioRecorder } from "@/components/use-audio-recorder";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import { MAX_RECORDING_SECONDS } from "@/lib/sarvam/order-extract";
import { cn } from "@/lib/utils";

type AssistantState = "ready" | "listening" | "thinking" | "speaking" | "escalated";

interface VoiceTurn {
  id: string;
  kind: "family" | "answer" | "escalated";
  text: string;
  urgent?: boolean;
  audioUrl?: string | null;
}

interface VoiceAssistantSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  token: string;
  bedNumber: string;
  language: SupportedLanguage;
  onTurnComplete: () => void;
}

const STATE_LABELS: Record<AssistantState, string> = {
  ready: "Ready — tap mic to speak",
  listening: "Listening... tap stop when done",
  thinking: "Checking doctor-approved guide...",
  speaking: "Playing approved answer...",
  escalated: "Escalated to Nurse",
};

export function VoiceAssistantSheet({
  open,
  onOpenChange,
  token,
  bedNumber,
  language,
  onTurnComplete,
}: VoiceAssistantSheetProps) {
  const [phase, setPhase] = useState<AssistantState>("ready");
  const [turns, setTurns] = useState<VoiceTurn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [blockedAudioUrl, setBlockedAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const turnSeqRef = useRef(0);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, phase]);

  function stopPlayback() {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }

  async function playAudio(url: string) {
    const el = audioRef.current;
    if (!el) return;
    setBlockedAudioUrl(null);
    el.src = url;
    try {
      setPhase("speaking");
      await el.play();
    } catch {
      setBlockedAudioUrl(url);
      setPhase("ready");
    }
  }

  async function sendVoiceTurn(blob: Blob, mimeType: string, extension: string) {
    setPhase("thinking");
    setError(null);
    setBlockedAudioUrl(null);

    turnSeqRef.current += 1;
    const turnId = `t-${turnSeqRef.current}`;
    setTurns((prev) => [
      ...prev,
      { id: `${turnId}-q`, kind: "family", text: "Voice question sent" },
    ]);

    const formData = new FormData();
    formData.append("audio", new File([blob], `voice-turn.${extension}`, { type: mimeType }));
    formData.append("language", language);

    try {
      const response = await fetch(`/api/b/${encodeURIComponent(token)}/ask`, {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        kind?: "answer" | "escalated";
        urgent?: boolean;
        text?: string;
        audioUrl?: string | null;
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Could not process voice question. Please ask the ward nurse.");
        setPhase("ready");
        return;
      }

      if (data.kind === "answer" && data.text) {
        setTurns((prev) => [
          ...prev,
          {
            id: `${turnId}-a`,
            kind: "answer",
            text: data.text!,
            audioUrl: data.audioUrl ?? null,
          },
        ]);
        onTurnComplete();
        if (data.audioUrl) {
          await playAudio(data.audioUrl);
        } else {
          setPhase("ready");
        }
        return;
      }

      const escalationMsg =
        data.message ??
        (data.urgent
          ? "Call the nurse now"
          : "Sent to the ward nurse. Reply will appear on the page.");
      setTurns((prev) => [
        ...prev,
        {
          id: `${turnId}-e`,
          kind: "escalated",
          text: escalationMsg,
          urgent: Boolean(data.urgent),
        },
      ]);
      setPhase("escalated");
      onTurnComplete();
    } catch {
      setError("Network error. Please press the bedside call bell or ask the ward nurse.");
      setPhase("ready");
    }
  }

  const {
    recording,
    start: startRecorder,
    stop: stopRecorder,
  } = useAudioRecorder({
    maxSeconds: MAX_RECORDING_SECONDS,
    unsupportedMessage: "Microphone unavailable. Close this sheet and type your question.",
    permissionErrorMessage: "Allow microphone permission to talk to the care assistant.",
    emptyRecordingMessage: "No speech detected. Tap the mic and try again.",
    onComplete: ({ blob, mimeType, extension }) => {
      void sendVoiceTurn(blob, mimeType, extension);
    },
    onError: (message) => {
      setError(message);
      setPhase("ready");
    },
  });

  function handleMicToggle() {
    if (recording) {
      stopRecorder();
      return;
    }
    stopPlayback();
    setError(null);
    setBlockedAudioUrl(null);
    setPhase("listening");
    void startRecorder();
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      if (recording) stopRecorder();
      stopPlayback();
    }
    onOpenChange(next);
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
        <Dialog.Content className="sheet-motion fixed bottom-0 left-1/2 z-50 flex max-h-[88dvh] w-[min(480px,100%)] -translate-x-1/2 flex-col overflow-hidden rounded-t-[28px] border-t border-border bg-canvas shadow-2xl focus-visible:outline-2 focus-visible:outline-ring">
          <audio
            ref={audioRef}
            onEnded={() => setPhase("ready")}
            onError={() => setPhase("ready")}
            hidden
          />

          {/* Handle + Header */}
          <div className="border-b border-border bg-surface px-5 pt-3 pb-4">
            <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-border" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <AudioLines className="h-5 w-5 text-brand" aria-hidden="true" />
                  <Dialog.Title className="font-display text-lg font-semibold text-ink">
                    Care Assistant · Bed {bedNumber}
                  </Dialog.Title>
                </div>
                <Dialog.Description className="mt-1 text-xs text-muted-foreground">
                  Answers only from your doctor-approved guide ({LANGUAGE_LABELS[language]}). Symptoms or dose changes escalate to the nurse.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Close voice assistant"
                  className="min-h-10 min-w-10 shrink-0"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Dialog.Close>
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Badge
                variant={phase === "escalated" ? "overdue" : phase === "listening" ? "prescribed" : "given"}
                className="px-3 py-1 text-xs"
              >
                {STATE_LABELS[phase]}
              </Badge>
            </div>
          </div>

          {/* Captions */}
          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {error ? (
              <Alert variant="destructive">
                <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            {turns.length === 0 && !error ? (
              <div className="rounded-2xl border border-dashed border-border bg-surface p-5 text-center">
                <p className="text-sm font-medium text-ink">Ask a quick question by voice</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Example: timing of the next medicine, food instructions, or a concern for the nurse.
                </p>
              </div>
            ) : null}

            <div className="space-y-2.5" aria-live="polite">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={cn(
                    "rounded-2xl border p-3.5 text-sm leading-relaxed",
                    turn.kind === "family" && "ml-8 border-border bg-surface text-muted-foreground",
                    turn.kind === "answer" && "mr-6 border-primary/30 bg-primary-soft text-ink",
                    turn.kind === "escalated" &&
                      (turn.urgent
                        ? "border-danger-solid bg-danger-solid text-white"
                        : "border-accent-warm/40 bg-surface text-ink"),
                  )}
                >
                  {turn.kind === "escalated" ? (
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                      <AlertOctagon className="h-3.5 w-3.5" aria-hidden="true" />
                      {turn.urgent ? "Urgent · Escalated to Nurse" : "Escalated to Nurse"}
                    </div>
                  ) : null}
                  <p className="[overflow-wrap:anywhere]">{turn.text}</p>
                  {turn.kind === "answer" && turn.audioUrl ? (
                    <button
                      type="button"
                      onClick={() => void playAudio(turn.audioUrl!)}
                      className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-xs font-semibold text-brand hover:bg-canvas"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Replay answer
                    </button>
                  ) : null}
                </div>
              ))}
            </div>

            {blockedAudioUrl ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => void playAudio(blockedAudioUrl)}
                className="min-h-11 w-full gap-2"
              >
                <Volume2 className="h-4 w-4" aria-hidden="true" />
                Tap to hear answer
              </Button>
            ) : null}
            <div ref={scrollEndRef} />
          </div>

          {/* Controls */}
          <div className="border-t border-border bg-surface px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            <div className="flex flex-col items-center gap-2.5">
              {(recording || phase === "speaking") ? (
                <div className="flex h-6 items-center gap-1" aria-hidden="true">
                  <span className="h-2 w-1 animate-pulse rounded-full bg-primary" />
                  <span className="h-4 w-1 animate-pulse rounded-full bg-primary [animation-delay:120ms]" />
                  <span className="h-6 w-1 animate-pulse rounded-full bg-primary [animation-delay:240ms]" />
                  <span className="h-4 w-1 animate-pulse rounded-full bg-primary [animation-delay:120ms]" />
                  <span className="h-2 w-1 animate-pulse rounded-full bg-primary" />
                </div>
              ) : null}

              <Button
                type="button"
                disabled={phase === "thinking"}
                onClick={handleMicToggle}
                className={cn(
                  "h-14 w-full max-w-xs gap-2 rounded-full text-base font-bold text-white",
                  recording ? "bg-danger-solid hover:bg-danger-ink" : "bg-primary",
                )}
              >
                {phase === "thinking" ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                    Checking...
                  </>
                ) : recording ? (
                  <>
                    <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    Stop &amp; send
                  </>
                ) : (
                  <>
                    <Mic className="h-5 w-5" aria-hidden="true" />
                    {turns.length === 0 ? "Start speaking" : "Ask another question"}
                  </>
                )}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
