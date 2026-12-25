"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, Sparkles, Square, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_RECORDING_SECONDS, type ExtractedOrder, type FrequencyPresetKey } from "@/lib/sarvam/order-extract";

export interface VoiceDraftResult {
  draft: ExtractedOrder;
  appliedPreset: FrequencyPresetKey | null;
  transcript: string;
}

interface VoiceOrderDictationProps {
  patientId: string;
  onDraftReady: (result: VoiceDraftResult) => void;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionForMime(mime: string): string {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export function VoiceOrderDictation({ patientId, onDraftReady }: VoiceOrderDictationProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [phase, setPhase] = useState<"idle" | "transcribing" | "extracting">("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);

  function cleanupStream() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    setRecording(false);
  }

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupStream();
    };
  }, []);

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
        body: JSON.stringify({ patientId, transcript: trimmed }),
      });
      const payload = (await response.json()) as {
        draft?: ExtractedOrder;
        appliedPreset?: FrequencyPresetKey | null;
        error?: string;
      };
      if (!response.ok || !payload.draft) {
        setError(
          payload.error ??
            "Could not extract order fields. Fill the form below manually.",
        );
        return;
      }
      onDraftReady({
        draft: payload.draft,
        appliedPreset: payload.appliedPreset ?? null,
        transcript: trimmed,
      });
    } catch {
      setError("Network error while extracting draft. Fill the form below manually.");
    } finally {
      setPhase("idle");
    }
  }

  async function transcribeBlob(blob: Blob, mimeType: string) {
    setPhase("transcribing");
    setError(null);
    try {
      const ext = extensionForMime(mimeType);
      const formData = new FormData();
      formData.append(
        "audio",
        new File([blob], `dictation.${ext}`, { type: mimeType || "audio/webm" }),
      );
      formData.append("patientId", patientId);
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
          payload.error ??
            "Transcription failed. Type the order manually in the form below.",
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

  async function startRecording() {
    setError(null);
    cancelledRef.current = false;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError("Microphone is not supported on this browser. Type the order manually below.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredMime = pickSupportedMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        cleanupStream();
        if (!cancelledRef.current && blob.size > 0) {
          void transcribeBlob(blob, mimeType);
        }
      };

      recorder.start();
      setRecording(true);
      setElapsedSeconds(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORDING_SECONDS) {
            recorderRef.current?.stop();
            return MAX_RECORDING_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch {
      cleanupStream();
      setError(
        "Microphone access was blocked or unavailable. Allow mic permission or type manually below.",
      );
    }
  }

  function stopRecording() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  function cancelRecording() {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      cleanupStream();
    }
  }

  const busy = phase !== "idle";

  return (
    <div className="space-y-3 rounded-[14px] border border-[#CBD5E1] bg-[#EEF2F6] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-bold text-[#0F172A]">Voice order dictation</span>
            <Badge variant="neutral" className="bg-white text-xs text-[#475569]">
              Saaras v4 + Sarvam 105B
            </Badge>
          </div>
          <p className="text-xs text-[#475569]">
            Speak up to {MAX_RECORDING_SECONDS}s (English or Hinglish). Extracted values are always a draft for your review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!recording ? (
            <Button
              type="button"
              disabled={busy}
              onClick={startRecording}
              className="h-[52px] gap-2 rounded-[10px] bg-[#0B5CAD] px-5 text-base font-semibold text-white hover:bg-[#094A8C]"
            >
              {busy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Mic className="h-5 w-5" aria-hidden="true" />
              )}
              {phase === "transcribing"
                ? "Transcribing..."
                : phase === "extracting"
                  ? "Extracting draft..."
                  : "Speak order"}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                onClick={stopRecording}
                className="h-[52px] gap-2 rounded-[10px] bg-[#B91C1C] px-5 text-base font-semibold text-white hover:bg-[#991B1B]"
              >
                <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                Stop ({elapsedSeconds}s / {MAX_RECORDING_SECONDS}s)
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={cancelRecording}
                className="h-[52px] gap-1.5 rounded-[10px] border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#0F172A]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </Button>
            </>
          )}
        </div>
      </div>

      {transcript || error ? (
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <Textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={2}
              placeholder="Or type/edit transcript here (e.g. Paracetamol 500 mg oral twice a day after food for 5 days)"
              className="min-h-[56px] flex-1 rounded-[10px] border-[#CBD5E1] bg-white text-sm text-[#0F172A]"
              aria-label="Dictation transcript"
            />
            <Button
              type="button"
              variant="outline"
              disabled={busy || recording || !transcript.trim()}
              onClick={() => void extractFromTranscript(transcript)}
              className="h-[52px] gap-1.5 rounded-[10px] border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#0B5CAD] hover:bg-[#E8F1FA]"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Fill draft
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
          <AlertTitle className="text-sm font-bold text-[#991B1B]">
            Voice extraction unavailable — manual entry still works
          </AlertTitle>
          <AlertDescription className="text-sm text-[#991B1B]">{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
