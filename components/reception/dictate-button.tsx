"use client";

import { useCallback, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAudioRecorder, type RecordedAudio } from "@/components/use-audio-recorder";
import type { AdmissionDictateDraft, DictateTarget } from "@/lib/reception-ai";

export interface DictateSuccessPayload {
  text: string;
  transcript: string;
  degraded: boolean;
  admissionDraft: AdmissionDictateDraft | null;
}

interface DictateButtonProps {
  target: DictateTarget;
  label?: string;
  languageCode?: string;
  disabled?: boolean;
  onResult: (result: DictateSuccessPayload) => void;
}

export function DictateButton({
  target,
  label = "Dictate",
  languageCode = "auto",
  disabled = false,
  onResult,
}: DictateButtonProps) {
  const [processing, setProcessing] = useState(false);

  const handleComplete = useCallback(
    async (audio: RecordedAudio) => {
      setProcessing(true);
      try {
        const formData = new FormData();
        const file = new File([audio.blob], `reception-dictate.${audio.extension}`, {
          type: audio.mimeType,
        });
        formData.append("file", file);
        formData.append("target", target);
        formData.append("languageCode", languageCode);

        const response = await fetch("/api/reception/dictate", {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json()) as {
          ok?: boolean;
          text?: string;
          transcript?: string;
          degraded?: boolean;
          admissionDraft?: AdmissionDictateDraft | null;
          error?: string;
        };
        if (!response.ok || !payload.ok) {
          toast.error(payload.error ?? "Sarvam Dictate is unavailable. Type details manually.");
          return;
        }
        onResult({
          text: payload.text ?? "",
          transcript: payload.transcript ?? "",
          degraded: Boolean(payload.degraded),
          admissionDraft: payload.admissionDraft ?? null,
        });
      } catch {
        toast.error("Network error while contacting Sarvam Dictate. Type details manually.");
      } finally {
        setProcessing(false);
      }
    },
    [languageCode, onResult, target],
  );

  const recorder = useAudioRecorder({
    maxSeconds: 30,
    onComplete: (audio) => {
      void handleComplete(audio);
    },
    onError: (msg) => {
      toast.error(msg);
    },
  });

  if (recorder.recording) {
    return (
      <Button
        type="button"
        variant="destructive"
        size="sm"
        onClick={recorder.stop}
        aria-label="Stop recording"
      >
        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
        Stop ({recorder.elapsedSeconds}s / 30s)
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || processing}
      onClick={() => void recorder.start()}
    >
      {processing ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <Mic className="h-4 w-4 text-brand" aria-hidden="true" />
      )}
      {processing ? "Transcribing…" : label}
    </Button>
  );
}
