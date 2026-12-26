"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const SPEEDS = [0.85, 1, 1.25] as const;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/** Computes character-weight cumulative thresholds for approximate follow-along highlight. */
function computeLineBoundaries(lines: string[]): number[] {
  if (lines.length === 0) return [];
  const weights = lines.map((line) => Math.max(8, line.trim().length));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let acc = 0;
  return weights.map((w) => {
    acc += w / total;
    return acc;
  });
}

function findActiveLineIndex(ratio: number, boundaries: number[]): number | null {
  if (boundaries.length === 0 || !Number.isFinite(ratio)) return null;
  for (let i = 0; i < boundaries.length; i += 1) {
    if (ratio <= boundaries[i]) return i;
  }
  return boundaries.length - 1;
}

interface AudioAnswerPlayerProps {
  src: string | null;
  /** Optional schedule lines for approximate character-weighted follow-along highlight. */
  lines?: string[];
  variant?: "hero" | "compact";
  title?: string;
  disabled?: boolean;
  onActiveLineChange?: (index: number | null) => void;
}

/**
 * Client-side Audio Answer Player (adapted from 21st.dev 43482 pattern, MIT):
 * play/pause, seek bar, 0.85x / 1x / 1.25x speed cycle, and optional approximate
 * character-weighted line highlight (zero backend word-timestamp metadata required).
 */
export function AudioAnswerPlayer(props: AudioAnswerPlayerProps) {
  return <AudioAnswerPlayerInner key={props.src ?? "none"} {...props} />;
}

function AudioAnswerPlayerInner({
  src,
  lines = [],
  variant = "hero",
  title = "Listen to instructions",
  disabled = false,
  onActiveLineChange,
}: AudioAnswerPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(1); // default 1x
  const [error, setError] = useState<string | null>(null);

  const boundaries = useMemo(() => computeLineBoundaries(lines), [lines]);
  const speed = SPEEDS[speedIdx];
  const isHero = variant === "hero";

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.playbackRate = speed;
    }
  }, [speed]);

  useEffect(() => {
    const el = audioRef.current;
    return () => {
      el?.pause();
    };
  }, []);

  function togglePlay() {
    const el = audioRef.current;
    if (!el || !src || disabled) return;
    if (el.paused) {
      setError(null);
      el.playbackRate = speed;
      el.play().catch(() => {
        setPlaying(false);
        setError("Could not play audio. Tap again or read the schedule below.");
      });
    } else {
      el.pause();
    }
  }

  function handleSeek(nextTime: number) {
    const el = audioRef.current;
    if (!el || !Number.isFinite(duration) || duration <= 0) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    if (lines.length > 0 && playing) {
      onActiveLineChange?.(findActiveLineIndex(nextTime / duration, boundaries));
    }
  }

  function cycleSpeed() {
    setSpeedIdx((prev) => (prev + 1) % SPEEDS.length);
  }

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      className={cn(
        isHero
          ? "rounded-[24px] bg-brand p-5 text-white shadow-lg"
          : "rounded-[14px] border border-border-soft bg-surface p-3 text-ink",
      )}
    >
      {src ? (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          className="hidden"
          onPlay={() => {
            setPlaying(true);
            if (lines.length > 0 && duration > 0) {
              onActiveLineChange?.(findActiveLineIndex(currentTime / duration, boundaries));
            }
          }}
          onPause={() => {
            setPlaying(false);
            onActiveLineChange?.(null);
          }}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
            onActiveLineChange?.(null);
          }}
          onLoadedMetadata={(e) => {
            setDuration(e.currentTarget.duration || 0);
            e.currentTarget.playbackRate = speed;
          }}
          onTimeUpdate={(e) => {
            const t = e.currentTarget.currentTime;
            const d = e.currentTarget.duration || duration;
            setCurrentTime(t);
            if (d > 0 && lines.length > 0 && !e.currentTarget.paused) {
              onActiveLineChange?.(findActiveLineIndex(t / d, boundaries));
            }
          }}
        />
      ) : null}

      <div
        className={cn(
          "flex items-center gap-3.5",
          isHero ? "flex-col text-center sm:flex-row sm:text-left" : "",
        )}
      >
        <button
          type="button"
          disabled={!src || disabled}
          onClick={togglePlay}
          aria-label={playing ? `Pause ${title}` : `Play ${title}`}
          className={cn(
            "pressable flex shrink-0 items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-50",
            isHero
              ? "h-[72px] w-[72px] bg-surface text-brand shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              : "h-12 w-12 bg-primary text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          )}
        >
          {playing ? (
            <Pause
              className={cn(isHero ? "h-8 w-8" : "h-5 w-5", "fill-current")}
              aria-hidden="true"
            />
          ) : (
            <Play
              className={cn(isHero ? "ml-1 h-8 w-8" : "ml-0.5 h-5 w-5", "fill-current")}
              aria-hidden="true"
            />
          )}
        </button>

        <div className="w-full min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className={cn("font-semibold", isHero ? "text-base text-white" : "text-sm text-ink")}>
              {!src
                ? "Audio preview unavailable"
                : playing
                  ? "Playing schedule…"
                  : title}
            </p>
            <button
              type="button"
              onClick={cycleSpeed}
              aria-label={`Playback speed ${speed}x. Tap to change.`}
              className={cn(
                "pressable inline-flex min-h-[34px] items-center rounded-full px-3 font-mono text-xs font-semibold tabular-nums",
                isHero
                  ? "border border-white/30 bg-white/15 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  : "border border-border bg-canvas text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              )}
            >
              {speed}x
            </button>
          </div>

          {src ? (
            <div className="space-y-1">
              <div className="relative flex items-center">
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 1}
                  step={0.1}
                  value={Math.min(currentTime, duration > 0 ? duration : 1)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Seek audio position"
                  disabled={duration <= 0}
                  className={cn(
                    "h-2 w-full cursor-pointer appearance-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2",
                    isHero
                      ? "bg-white/25 accent-white focus-visible:outline-white"
                      : "bg-border accent-primary focus-visible:outline-ring",
                  )}
                  style={{
                    background: isHero
                      ? `linear-gradient(to right, rgba(255,253,249,0.95) ${progressPct}%, rgba(255,255,255,0.25) ${progressPct}%)`
                      : `linear-gradient(to right, var(--primary) ${progressPct}%, var(--border) ${progressPct}%)`,
                  }}
                />
              </div>
              <div
                className={cn(
                  "flex items-center justify-between font-mono text-xs tabular-nums",
                  isHero ? "text-white/80" : "text-muted-foreground",
                )}
              >
                <span>{formatClock(currentTime)}</span>
                <span>{formatClock(duration)}</span>
              </div>
            </div>
          ) : null}

          {isHero && lines.length > 0 && src ? (
            <p className="text-xs text-white/75">Follow-along highlight is approximate.</p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className={cn("text-xs font-semibold", isHero ? "text-danger-bg" : "text-danger-ink")}
            >
              {error}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
