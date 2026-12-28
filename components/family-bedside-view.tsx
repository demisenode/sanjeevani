"use client";

import { useState, type FormEvent } from "react";
import { Tabs } from "radix-ui";
import { motion } from "motion/react";
import { toast } from "sonner";
import useSWR from "swr";
import {
  AlertOctagon,
  AudioLines,
  Loader2,
  Mic,
  Send,
  Square,
  Volume2,
} from "lucide-react";
import { AudioAnswerPlayer } from "@/components/family/audio-answer-player";
import { VoiceAssistantSheet } from "@/components/family/voice-assistant-sheet";
import { PRANA_SPRING } from "@/components/motion-provider";
import { useAudioRecorder } from "@/components/use-audio-recorder";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  APP_NAME,
  LANGUAGE_LABELS,
  PROTOTYPE_NOTICE,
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
  initialCallOpen?: boolean;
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
  initialCallOpen = false,
}: FamilyBedsideViewProps) {
  const [guides, setGuides] = useState<FamilyApprovedGuide[]>(initialGuides);
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>(
    initialGuides[0]?.language ?? "hi-IN",
  );
  const [activeLineIndex, setActiveLineIndex] = useState<number | null>(null);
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
  const [linkRevoked, setLinkRevoked] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(initialCallOpen);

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
          setActiveLineIndex(null);
        }
      },
    },
  );
  const questions = repliesData?.questions ?? [];

  const activeGuide =
    guides.find((g) => g.language === selectedLang) ?? guides[0] ?? null;
  const activeLanguage = activeGuide?.language ?? selectedLang;

  function switchLanguage(language: SupportedLanguage) {
    if (recording || language === activeLanguage) return;
    setActiveLineIndex(null);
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

  const orderedPills = [
    ...FIXED_PILL_ORDER.filter((pill) => guides.some((g) => g.language === pill.code)),
    ...guides
      .filter((g) => !FIXED_PILL_ORDER.some((p) => p.code === g.language))
      .map((g) => ({ code: g.language, label: LANGUAGE_LABELS[g.language] })),
  ];

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 pt-5 pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))]">
      {/* Header — strictly bed number only (zero diagnosis, full name, or UHID) */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">
            {APP_NAME} bedside guide ·{" "}
            <span role="note" className="text-accent-warm">
              {PROTOTYPE_NOTICE}
            </span>
          </p>
          <h1 className="font-display text-3xl leading-[1.1] font-semibold tracking-[-0.025em] text-ink tabular-nums [overflow-wrap:anywhere]">
            बेड {bedNumber}
          </h1>
        </div>
        <Badge variant={guides.length > 0 ? "given" : "prescribed"} className="shrink-0 py-1.5">
          {guides.length > 0 ? "Doctor approved" : "Pending review"}
        </Badge>
      </header>

      {linkRevoked ? (
        <Alert variant="destructive">
          <AlertOctagon className="h-5 w-5" aria-hidden="true" />
          <AlertTitle className="font-bold">
            This bedside QR link is no longer active
          </AlertTitle>
          <AlertDescription className="text-base">
            Please ask the ward nurse for a new QR code to view current instructions.
          </AlertDescription>
        </Alert>
      ) : null}

      {urgentBanner ? (
        <Alert className="border-danger-solid bg-danger-solid text-white">
          <AlertOctagon className="h-6 w-6 text-white" aria-hidden="true" />
          <AlertTitle className="font-display text-xl font-semibold text-white">
            {urgentBanner}
          </AlertTitle>
          <AlertDescription className="text-base text-white">
            Urgent alert sent to the ward nurse right now. Please press the bedside call bell too.
          </AlertDescription>
        </Alert>
      ) : null}

      {!linkRevoked ? (
        <Button
          type="button"
          onClick={() => setAssistantOpen(true)}
          className="h-14 w-full gap-2 rounded-full bg-primary text-base font-bold text-white shadow-sm"
        >
          <AudioLines className="h-5 w-5" aria-hidden="true" />
          Talk to Care Assistant
        </Button>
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
          <Tabs.List
            className="flex flex-wrap gap-2"
            aria-label="Approved languages"
          >
            {orderedPills.map((pill) => {
              const isSelected = activeLanguage === pill.code;
              return (
                <Tabs.Trigger
                  key={pill.code}
                  value={pill.code}
                  disabled={recording}
                  className={cn(
                    "pressable relative inline-flex min-h-[50px] items-center justify-center rounded-full border-[1.5px] px-5 text-base font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
                    isSelected
                      ? "border-transparent text-white"
                      : "prana-hover-surface border-border bg-surface text-ink",
                  )}
                >
                  {isSelected ? (
                    <motion.span
                      layoutId="family-active-lang"
                      transition={PRANA_SPRING}
                      className="absolute inset-0 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span className="relative z-10">{pill.label}</span>
                </Tabs.Trigger>
              );
            })}
          </Tabs.List>

          <Tabs.Content
            value={activeLanguage}
            className="enter-rise flex flex-col gap-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <AudioAnswerPlayer
              src={activeGuide.audioUrl}
              lines={activeGuide.lines}
              variant="hero"
              title="Tap to listen"
              onActiveLineChange={setActiveLineIndex}
            />

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Today&apos;s schedule</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5">
                  {activeGuide.lines.map((line, idx) => {
                    const isActive = activeLineIndex === idx;
                    return (
                      <li
                        key={`${idx}-${line.slice(0, 12)}`}
                        className={cn(
                          "rounded-[14px] border p-3.5 text-base leading-[1.68] text-ink tabular-nums [overflow-wrap:anywhere] transition-colors duration-200",
                          isActive
                            ? "border-brand/30 bg-primary-soft font-semibold"
                            : "border-border-soft bg-canvas",
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              "mt-2.5 h-2 w-2 shrink-0 rounded-full transition-colors duration-200",
                              isActive ? "bg-brand" : "bg-border",
                            )}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">{line}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          </Tabs.Content>
        </Tabs.Root>
      ) : !linkRevoked ? (
        <Card>
          <CardHeader>
            <CardTitle>No approved guide yet</CardTitle>
          </CardHeader>
          <CardContent className="text-base text-muted-foreground">
            The doctor has not approved instructions for this bed yet. You can still ask the nurse
            below.
          </CardContent>
        </Card>
      ) : null}

      {instantAnswer ? (
        <Alert className="border-success-border bg-success-surface text-success-ink">
          <Volume2 className="h-5 w-5 text-success-ink" aria-hidden="true" />
          <AlertTitle className="flex flex-wrap items-center gap-2 font-bold text-success-ink">
            <span>From approved instructions</span>
            {instantAnswer.language && instantAnswer.language !== activeLanguage ? (
              <Badge variant="neutral" className="border-success-border bg-surface text-success-ink">
                {isSupportedLanguage(instantAnswer.language)
                  ? LANGUAGE_LABELS[instantAnswer.language]
                  : instantAnswer.language}
              </Badge>
            ) : null}
          </AlertTitle>
          <AlertDescription className="mt-1.5 w-full space-y-2.5 text-base leading-[1.65] text-success-ink">
            <p>{instantAnswer.text}</p>
            {instantAnswer.audioUrl ? (
              <AudioAnswerPlayer
                src={instantAnswer.audioUrl}
                variant="compact"
                title="Listen to answer"
              />
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

      {escalatedNote ? (
        <Alert className="border-info-solid/30 bg-info-bg text-info-ink">
          <AlertDescription className="text-base font-medium text-info-ink">
            {escalatedNote}
          </AlertDescription>
        </Alert>
      ) : null}

      {askError ? (
        <Alert variant="destructive">
          <AlertDescription className="text-sm font-medium">{askError}</AlertDescription>
        </Alert>
      ) : null}

      {questions.length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Your questions &amp; nurse replies</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {questions.map((q) => (
              <div
                key={q.id}
                className="space-y-2.5 rounded-[14px] border border-border-soft bg-canvas p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="min-w-0 text-sm leading-relaxed font-semibold [overflow-wrap:anywhere] text-ink">
                    {q.originalText}
                  </p>
                  <Badge
                    variant={
                      q.status === "answered"
                        ? "given"
                        : q.status === "closed"
                          ? "neutral"
                          : q.urgent
                            ? "overdue"
                            : "prescribed"
                    }
                    className="shrink-0"
                  >
                    {q.status === "answered"
                      ? "Replied"
                      : q.status === "closed"
                        ? "Closed"
                        : q.urgent
                          ? "Urgent"
                          : "Waiting"}
                  </Badge>
                </div>
                {q.replyText ? (
                  <div className="space-y-2 rounded-[12px] border border-success-border bg-surface p-3">
                    <p className="text-sm leading-[1.65] [overflow-wrap:anywhere] text-success-ink">
                      {q.replyText}
                    </p>
                    {q.replyAudioUrl ? (
                      <AudioAnswerPlayer
                        src={q.replyAudioUrl}
                        variant="compact"
                        title="Listen to nurse reply"
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <VoiceAssistantSheet
        open={assistantOpen && !linkRevoked}
        onOpenChange={setAssistantOpen}
        token={token}
        bedNumber={bedNumber}
        language={activeLanguage}
        onTurnComplete={() => {
          void mutateReplies();
        }}
      />

      {/* Soft scroll-fade scrim + fixed bottom Ask bar */}
      <div className="dock-scrim" aria-hidden="true" />
      <div className="fixed inset-x-0 bottom-0 z-40 px-3 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
        <div className="prana-shadow-dock mx-auto flex w-full max-w-md items-center gap-2 rounded-full border border-border bg-surface/94 p-2 backdrop-blur-[18px]">
          <Button
            type="button"
            disabled={asking}
            onClick={recording ? stopVoiceQuestion : () => void startVoiceQuestion()}
            className={cn(
              "h-[54px] shrink-0 gap-2 px-4 text-sm font-bold text-white",
              recording ? "bg-danger-solid hover:bg-danger-ink" : "bg-primary",
            )}
            aria-label={recording ? "Stop recording question" : "Ask by voice"}
            aria-pressed={recording}
          >
            {recording ? (
              <Square className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="h-5 w-5" aria-hidden="true" />
            )}
            {recording ? "Stop" : "Ask"}
          </Button>
          <form onSubmit={handleTypedSubmit} className="flex min-w-0 flex-1 items-center gap-1.5">
            <Input
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder={recording ? "Listening..." : "Type a question..."}
              aria-label="Type a question for the nurse"
              enterKeyHint="send"
              autoComplete="off"
              className="min-h-[50px] flex-1 rounded-full border-transparent bg-canvas px-4 text-base"
              disabled={asking || recording}
            />
            <Button
              type="submit"
              size="icon"
              disabled={asking || recording || !questionText.trim()}
              className="h-[50px] w-[50px] shrink-0"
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
