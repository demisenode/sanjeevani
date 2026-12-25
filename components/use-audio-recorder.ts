"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface RecordedAudio {
  blob: Blob;
  mimeType: string;
  extension: string;
}

export interface UseAudioRecorderOptions {
  maxSeconds: number;
  onComplete: (audio: RecordedAudio) => void;
  onError?: (message: string) => void;
  unsupportedMessage?: string;
  permissionErrorMessage?: string;
  emptyRecordingMessage?: string;
}

export interface UseAudioRecorderResult {
  recording: boolean;
  elapsedSeconds: number;
  start: () => Promise<void>;
  stop: () => void;
  cancel: () => void;
}

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionForMime(mime: string): string {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

export function useAudioRecorder({
  maxSeconds,
  onComplete,
  onError,
  unsupportedMessage = "Microphone is not supported on this browser.",
  permissionErrorMessage = "Microphone access was blocked or unavailable.",
  emptyRecordingMessage = "No audio was captured. Please try speaking again.",
}: UseAudioRecorderOptions): UseAudioRecorderResult {
  const [recording, setRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const tickIntervalRef = useRef<number | null>(null);
  const stopTimeoutRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const unmountedRef = useRef(false);
  const attemptIdRef = useRef(0);
  const startingRef = useRef(false);
  const stoppingRef = useRef(false);

  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  const emptyMsgRef = useRef(emptyRecordingMessage);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    emptyMsgRef.current = emptyRecordingMessage;
  }, [emptyRecordingMessage]);

  const clearTimers = useCallback(() => {
    if (tickIntervalRef.current !== null) {
      window.clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    if (stopTimeoutRef.current !== null) {
      window.clearTimeout(stopTimeoutRef.current);
      stopTimeoutRef.current = null;
    }
  }, []);

  const stopTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    clearTimers();
    stopTracks();
    recorderRef.current = null;
    startingRef.current = false;
    stoppingRef.current = false;
    if (!unmountedRef.current) {
      setRecording(false);
    }
  }, [clearTimers, stopTracks]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || stoppingRef.current || recorder.state === "inactive") {
      return;
    }
    stoppingRef.current = true;
    clearTimers();
    recorder.stop();
  }, [clearTimers]);

  const cancel = useCallback(() => {
    attemptIdRef.current += 1;
    cancelledRef.current = true;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      if (!stoppingRef.current) {
        stoppingRef.current = true;
        clearTimers();
        recorder.stop();
      }
    } else {
      cleanup();
    }
  }, [clearTimers, cleanup]);

  const start = useCallback(async () => {
    if (startingRef.current || stoppingRef.current || recorderRef.current) {
      return;
    }

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      onErrorRef.current?.(unsupportedMessage);
      return;
    }

    startingRef.current = true;
    cancelledRef.current = false;
    const attemptId = ++attemptIdRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      if (
        unmountedRef.current ||
        cancelledRef.current ||
        attemptId !== attemptIdRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        if (attemptId === attemptIdRef.current) {
          startingRef.current = false;
        }
        return;
      }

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

      recorder.onerror = () => {
        chunksRef.current = [];
        cleanup();
        if (!unmountedRef.current) {
          onErrorRef.current?.(permissionErrorMessage);
        }
      };

      recorder.onstop = () => {
        const mimeType = recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        const wasCancelled = cancelledRef.current || unmountedRef.current;
        cleanup();

        if (wasCancelled) return;

        if (blob.size === 0) {
          onErrorRef.current?.(emptyMsgRef.current);
          return;
        }

        onCompleteRef.current({
          blob,
          mimeType,
          extension: extensionForMime(mimeType),
        });
      };

      recorder.start();
      startingRef.current = false;
      setRecording(true);
      setElapsedSeconds(0);

      tickIntervalRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => Math.min(prev + 1, maxSeconds));
      }, 1000);

      stopTimeoutRef.current = window.setTimeout(() => {
        if (!unmountedRef.current) {
          setElapsedSeconds(maxSeconds);
        }
        stop();
      }, maxSeconds * 1000);
    } catch {
      cleanup();
      if (!unmountedRef.current) {
        onErrorRef.current?.(permissionErrorMessage);
      }
    }
  }, [cleanup, maxSeconds, permissionErrorMessage, stop, unsupportedMessage]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      attemptIdRef.current += 1;
      cancelledRef.current = true;
      clearTimers();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          // Recorder may already be inactive during teardown.
        }
      }
      stopTracks();
      recorderRef.current = null;
    };
  }, [clearTimers, stopTracks]);

  return { recording, elapsedSeconds, start, stop, cancel };
}
