"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Tabs } from "radix-ui";
import { toast } from "sonner";
import useSWR from "swr";
import {
  AlertOctagon,
  Loader2,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Volume2,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAudioRecorder } from "@/components/use-audio-recorder";
import {
  APP_NAME,
  LANGUAGE_LABELS,
  isSupportedLanguage,
  type SupportedLanguage,
} from "@/lib/constants";
import type { FamilyApprovedGuide } from "@/lib/family-guides";
import { MAX_RECORDING_SECONDS } from "@/lib/sarvam/order-extract";
import { cn } from "@/lib/utils";

function sameGuideShape(a: FamilyApprovedGuide[], b: FamilyApprovedGuide[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((guide, index) => {
    const next = b[index];
    if (!next) return false;
    return (
      guide.language === next.language &&
      guide.approvedAt === next.approvedAt &&
      Boolean(guide.audioUrl) === Boolean(next.audioUrl) &&
      guide.lines.length === next.lines.length &&
      guide.lines.every((line, lineIndex) => line === next.lines[lineIndex])
    );
  });
}

interface PolledQuestion {
  id: string;
  originalText: string;
  urgent: boolean;
  status: string;
  replyText: string | null;
  replyAudioUrl: string | null;
  createdAt: string;
  repliedAt: string | null;
}

interface RepliesResponse {
  questions?: PolledQuestion[];
  guides?: FamilyApprovedGuide[];
}

interface RepliesFetchError extends Error {
  status: number;
}

async function fetchReplies(url: string): Promise<RepliesResponse> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    const err = new Error("Failed to load replies") as RepliesFetchError;
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as RepliesResponse;
}

function isLinkInactiveError(err: unknown): boolean {
  if (!err || typeof err !== "object" || !("status" in err)) return false;
  const status = (err as { status?: unknown }).status;
  return status === 401 || status === 403 || status === 404 || status === 410;
}

interface FamilyBedsideViewProps {
  token: string;
  bedNumber: string;
  guides: FamilyApprovedGuide[];
}

const FIXED_PILL_ORDER: Array<{ code: SupportedLanguage; label: string }> = [
  { code: "hi-IN", label: "हिन्दी" },
  { code: "ta-IN", label: "தமிழ்" },
  { code: "en-IN", label: "English" },
];

export function FamilyBedsideView({
  token,
  bedNumber,
  guides: initialGuides,
}: FamilyBedsideViewProps) {
  const [guides, setGuides] = useState<FamilyApprovedGuide[]>(initialGuides);
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(
    initialGuides[0]?.language ?? "hi-IN",
  );
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [audioErrorState, setAudioErrorState] = useState<{ key: string; message: string } | null>(null);
  const [questionText, setQuestionText] = useState("");
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [instantAnswer, setInstantAnswer] = useState<{
    text: string;
    language: string | null;
    audioUrl: string | null;
  } | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<string | null>(null);
  const [escalatedNote, setEscalatedNote] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [linkRevoked, setLinkRevoked] = useState(false);

  const { data: repliesData, mutate: mutateReplies } = useSWR<RepliesResponse>(
    linkRevoked ? null : `/api/b/${encodeURIComponent(token)}/replies`,
    fetchReplies,
    {
      refreshInterval: 5000,
      refreshWhenHidden: false,
      revalidateOnFocus: true,
      shouldRetryOnError: (err) => !isLinkInactiveError(err),
      onSuccess: (data) => {
        if (data.guides) {
          setGuides((prev) => (sameGuideShape(prev, data.guides!) ? prev : data.guides!));
        }
      },
      onError: (err) => {
        if (isLinkInactiveError(err)) {
          setLinkRevoked(true);
          setGuides([]);
          setPlayingKey(null);
        }
      },
    },
  );
  const questions = repliesData?.questions ?? [];

  const activeGuide =
    guides.find((g) => g.language === selectedLang) ?? guides[0] ?? null;
  // If the selected guide disappears (e.g. doctor revoked that language), use the first available one.
  const activeLanguage = activeGuide?.language ?? selectedLang;
  const activeGuideKey = activeGuide
    ? `${activeGuide.language}|${activeGuide.approvedAt ?? ""}|${activeGuide.audioUrl ?? ""}|${activeGuide.lines.join("\n")}`
    : "";
  // Playback state is tied to the guide it started on, so a refreshed/revoked guide resets play.
  const playing = playingKey !== null && playingKey === activeGuideKey;
  const audioError =
    audioErrorState !== null && audioErrorState.key === activeGuideKey
      ? audioErrorState.message
      : null;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }, [activeGuideKey]);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      setAudioErrorState(null);
      setPlayingKey(activeGuideKey);
      el.play().catch(() => {
        const message = "Could not play audio. Tap again or read the schedule below.";
        setPlayingKey(null);
        setAudioErrorState({
          key: activeGuideKey,
          message,
        });
        toast.error(message);
      });
    } else {
      el.pause();
      setPlayingKey(null);
    }
  }

  function switchLanguage(language: SupportedLanguage) {
    if (recording || language === activeLanguage) return;
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setPlayingKey(null);
    setAudioErrorState(null);
    setSelectedLang(language);
  }

  async function submitAskPayload(body: FormData | string, isJson: boolean) {
    setAsking(true);
    setAskError(null);
    setInstantAnswer(null);
    setUrgentBanner(null);
    setEscalatedNote(null);

    try {
      const response = await fetch(`/api/b/${encodeURIComponent(token)}/ask`, {
        method: "POST",
        headers: isJson ? { "Content-Type": "application/json" } : undefined,
        body,
      });
      const data = (await response.json()) as {
        kind?: "answer" | "escalated";
        urgent?: boolean;
        text?: string;
        language?: string | null;
        audioUrl?: string | null;
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        const message = data.error ?? "Could not send question. Please call the nurse.";
        setAskError(message);
        toast.error(message);
        return;
      }
      if (data.kind === "answer" && data.text) {
        setInstantAnswer({
          text: data.text,
          language: data.language ?? null,
          audioUrl: data.audioUrl ?? null,
        });
      } else if (data.urgent) {
        setUrgentBanner(data.message ?? "Call the nurse now");
      } else {
        setEscalatedNote(data.message ?? "Sent to the ward nurse. Reply will appear here.");
      }
      setQuestionText("");
      void mutateReplies();
    } catch {
      const message = "Network error. Please call the ward nurse directly.";
      setAskError(message);
      toast.error(message);
    } finally {
      setAsking(false);
    }
  }

  function handleTypedSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (asking || recording || !questionText.trim()) return;
    void submitAskPayload(
      JSON.stringify({ text: questionText, language: activeLanguage }),
      true,
    );
  }

  const {
    recording,
    start: startRecorder,
    stop: stopVoiceQuestion,
  } = useAudioRecorder({
    maxSeconds: MAX_RECORDING_SECONDS,
    unsupportedMessage: "Microphone unavailable. Type your question below.",
    permissionErrorMessage: "Allow mic permission or type your question below.",
    emptyRecordingMessage: "No audio was captured. Try again or type your question below.",
    onComplete: ({ blob, mimeType, extension }) => {
      const formData = new FormData();
      formData.append(
        "audio",
        new File([blob], `question.${extension}`, { type: mimeType }),
      );
      formData.append("language", activeLanguage);
      void submitAskPayload(formData, false);
    },
    onError: (message) => {
      setAskError(message);
      toast.error(message);
    },
  });

  function startVoiceQuestion() {
    setAskError(null);
    void startRecorder();
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 pb-32">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#475569]">
            {APP_NAME} Bedside Guide
          </p>
          <h1 className="text-2xl font-bold text-[#0F172A]">Bed {bedNumber}</h1>
        </div>
        <Badge variant={guides.length > 0 ? "given" : "prescribed"} className="px-3 py-1 text-xs">
          {guides.length > 0 ? "Doctor approved" : "Pending review"}
        </Badge>
      </header>

      {linkRevoked ? (
        <Alert className="border-[#B91C1C] bg-[#FEE2E2] text-[#991B1B]">
          <AlertOctagon className="h-5 w-5 text-[#991B1B]" aria-hidden="true" />
          <AlertTitle className="font-bold text-[#991B1B]">
            This bedside QR link is no longer active
          </AlertTitle>
          <AlertDescription className="text-base text-[#991B1B]">
            Please ask the ward nurse for a new QR code to view current instructions.
          </AlertDescription>
        </Alert>
      ) : null}

      {urgentBanner ? (
        <Alert className="border-[#B91C1C] bg-[#B91C1C] text-white">
          <AlertOctagon className="h-6 w-6 text-white" aria-hidden="true" />
          <AlertTitle className="text-xl font-bold text-white">{urgentBanner}</AlertTitle>
          <AlertDescription className="text-base text-white">
            Urgent alert sent to the ward nurse right now. Please press the bedside call bell too.
          </AlertDescription>
        </Alert>
      ) : null}

      {!linkRevoked && guides.length > 0 && activeGuide ? (
        <Tabs.Root
          value={activeLanguage}
          onValueChange={(value) => {
            if (isSupportedLanguage(value)) {
              switchLanguage(value);
            }
          }}
          className="flex flex-col gap-4"
        >
          <Tabs.List className="flex flex-wrap gap-2" aria-label="Approved languages">
            {FIXED_PILL_ORDER.filter((pill) =>
              guides.some((g) => g.language === pill.code),
            ).map((pill) => (
              <Tabs.Trigger
                key={pill.code}
                value={pill.code}
                disabled={recording}
                className="min-h-[48px] rounded-full border border-[#CBD5E1] bg-white px-5 text-base font-semibold text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5CAD] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:border-[#0B5CAD] data-[state=active]:bg-[#0B5CAD] data-[state=active]:text-white"
              >
                {pill.label}
              </Tabs.Trigger>
            ))}
            {guides
              .filter((g) => !FIXED_PILL_ORDER.some((p) => p.code === g.language))
              .map((g) => (
                <Tabs.Trigger
                  key={g.language}
                  value={g.language}
                  disabled={recording}
                  className="min-h-[48px] rounded-full border border-[#CBD5E1] bg-white px-5 text-base font-semibold text-[#0F172A] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5CAD] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:border-[#0B5CAD] data-[state=active]:bg-[#0B5CAD] data-[state=active]:text-white"
                >
                  {LANGUAGE_LABELS[g.language]}
                </Tabs.Trigger>
              ))}
          </Tabs.List>

          <Tabs.Content value={activeLanguage} className="flex flex-col gap-4 focus-visible:outline-none">
            <Card className="border-[#CBD5E1] bg-[#0F3D6E] text-white">
              <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
                <button
                  type="button"
                  disabled={!activeGuide.audioUrl}
                  onClick={togglePlay}
                  aria-label={playing ? "Pause instructions" : "Play instructions"}
                  className="flex h-[84px] w-[84px] items-center justify-center rounded-full bg-white text-[#0F3D6E] shadow-lg transition-transform active:scale-95 disabled:opacity-50"
                >
                  {playing ? (
                    <Pause className="h-10 w-10 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="ml-1 h-10 w-10 fill-current" aria-hidden="true" />
                  )}
                </button>
                <p className="text-lg font-bold">
                  {playing ? "Playing schedule..." : "Tap to listen"}
                </p>
                {audioError ? (
                  <p className="text-xs font-medium text-[#FEE2E2]" role="alert">
                    {audioError}
                  </p>
                ) : null}
                {activeGuide.audioUrl ? (
                  <audio
                    key={activeGuide.language}
                    ref={audioRef}
                    src={activeGuide.audioUrl}
                    onEnded={() => setPlayingKey(null)}
                    onPause={() => setPlayingKey(null)}
                    onPlay={() => setPlayingKey(activeGuideKey)}
                    className="hidden"
                  />
                ) : (
                  <p className="text-xs text-white/80">Audio preview unavailable right now.</p>
                )}
              </CardContent>
            </Card>

            <Card className="border-[#CBD5E1] bg-white">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg text-[#0F172A]">Today&apos;s schedule</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5">
                  {activeGuide.lines.map((line, idx) => (
                    <li
                      key={`${idx}-${line.slice(0, 12)}`}
                      className="rounded-[10px] border border-[#CBD5E1] bg-[#EEF2F6] p-3 text-base leading-relaxed text-[#0F172A]"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </Tabs.Content>
        </Tabs.Root>
      ) : !linkRevoked ? (
        <Card className="border-[#CBD5E1] bg-white">
          <CardHeader>
            <CardTitle>No approved guide yet</CardTitle>
          </CardHeader>
          <CardContent className="text-base text-[#475569]">
            The doctor has not approved instructions for this bed yet. You can still ask the nurse
            below.
          </CardContent>
        </Card>
      ) : null}

      {instantAnswer ? (
        <Alert className="border-[#047857] bg-[#D1FAE5] text-[#065F46]">
          <Volume2 className="h-5 w-5 text-[#065F46]" aria-hidden="true" />
          <AlertTitle className="flex flex-wrap items-center gap-2 font-bold text-[#065F46]">
            <span>From approved instructions</span>
            {instantAnswer.language && instantAnswer.language !== activeLanguage ? (
              <Badge variant="neutral" className="border-[#047857]/40 bg-white text-xs text-[#065F46]">
                {isSupportedLanguage(instantAnswer.language)
                  ? LANGUAGE_LABELS[instantAnswer.language]
                  : instantAnswer.language}
              </Badge>
            ) : null}
          </AlertTitle>
          <AlertDescription className="mt-1 space-y-2 text-base text-[#065F46]">
            <p>{instantAnswer.text}</p>
            {instantAnswer.audioUrl ? (
              <audio controls src={instantAnswer.audioUrl} className="w-full" />
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {escalatedNote ? (
        <Alert className="border-[#0284C7] bg-[#E0F2FE] text-[#0369A1]">
          <AlertDescription className="text-base font-medium text-[#0369A1]">
            {escalatedNote}
          </AlertDescription>
        </Alert>
      ) : null}

      {askError ? (
        <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
          <AlertDescription className="text-sm font-medium text-[#991B1B]">
            {askError}
          </AlertDescription>
        </Alert>
      ) : null}

      {questions.length > 0 ? (
        <Card className="border-[#CBD5E1] bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-[#0F172A]">Your questions &amp; nurse replies</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {questions.map((q) => (
              <div
                key={q.id}
                className="space-y-2 rounded-[10px] border border-[#CBD5E1] bg-[#EEF2F6] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0F172A]">{q.originalText}</p>
                  <Badge variant={q.status === "answered" ? "given" : q.urgent ? "overdue" : "prescribed"}>
                    {q.status === "answered" ? "Replied" : q.urgent ? "Urgent" : "Waiting"}
                  </Badge>
                </div>
                {q.replyText ? (
                  <div className="space-y-2 rounded-lg border border-[#047857]/30 bg-white p-2.5">
                    <p className="text-sm text-[#065F46]">{q.replyText}</p>
                    {q.replyAudioUrl ? (
                      <audio controls src={q.replyAudioUrl} className="w-full" />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 border-t border-[#CBD5E1] bg-white p-3 shadow-lg">
        <div className="mx-auto flex w-full max-w-md items-center gap-2">
          <Button
            type="button"
            disabled={asking}
            onClick={recording ? stopVoiceQuestion : () => void startVoiceQuestion()}
            className={cn(
              "h-[56px] shrink-0 gap-2 rounded-[10px] px-4 text-base font-semibold text-white",
              recording ? "bg-[#B91C1C]" : "bg-[#0B5CAD]",
            )}
            aria-label={recording ? "Stop recording question" : "Ask by voice"}
          >
            {recording ? (
              <Square className="h-5 w-5 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
            {recording ? "Stop" : "Ask"}
          </Button>
          <form onSubmit={handleTypedSubmit} className="flex flex-1 items-center gap-2">
            <Input
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Or type a question..."
              aria-label="Type a question for the nurse"
              className="h-[56px] flex-1 rounded-[10px] border-[#CBD5E1] text-base"
              disabled={asking || recording}
            />
            <Button
              type="submit"
              disabled={asking || recording || !questionText.trim()}
              className="h-[56px] w-[56px] shrink-0 rounded-[10px] bg-[#0F3D6E] text-white"
              aria-label="Send question"
            >
              {asking ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-5 w-5" aria-hidden="true" />
              )}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
