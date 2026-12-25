"use client";

import { useEffect, useRef, useState } from "react";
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
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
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
  const [questionText, setQuestionText] = useState("");
  const [asking, setAsking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [askError, setAskError] = useState<string | null>(null);
  const [instantAnswer, setInstantAnswer] = useState<{
    text: string;
    audioUrl: string | null;
  } | null>(null);
  const [urgentBanner, setUrgentBanner] = useState<string | null>(null);
  const [escalatedNote, setEscalatedNote] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PolledQuestion[]>([]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const activeGuide =
    guides.find((g) => g.language === selectedLang) ?? guides[0] ?? null;
  // If the selected guide disappears (e.g. doctor revoked that language), use the first available one.
  const activeLanguage = activeGuide?.language ?? selectedLang;
  const activeGuideKey = activeGuide
    ? `${activeGuide.language}|${activeGuide.approvedAt ?? ""}|${activeGuide.audioUrl ?? ""}|${activeGuide.lines.join("\n")}`
    : "";
  // Playback state is tied to the guide it started on, so a refreshed/revoked guide resets play.
  const playing = playingKey !== null && playingKey === activeGuideKey;

  useEffect(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
  }, [activeGuideKey]);

  useEffect(() => {
    let active = true;
    const fetchReplies = async () => {
      try {
        const res = await fetch(`/api/b/${encodeURIComponent(token)}/replies`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          questions?: PolledQuestion[];
          guides?: FamilyApprovedGuide[];
        };
        if (!active) return;
        if (data.questions) {
          setQuestions(data.questions);
        }
        if (data.guides) {
          setGuides((prev) => (sameGuideShape(prev, data.guides!) ? prev : data.guides!));
        }
      } catch {
        // Silent retry on next 5s poll.
      }
    };
    void fetchReplies();
    const id = window.setInterval(() => void fetchReplies(), 5000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [token]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlayingKey(activeGuideKey);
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
        audioUrl?: string | null;
        message?: string;
        error?: string;
      };
      if (!response.ok) {
        setAskError(data.error ?? "Could not send question. Please call the nurse.");
        return;
      }
      if (data.kind === "answer" && data.text) {
        setInstantAnswer({ text: data.text, audioUrl: data.audioUrl ?? null });
      } else if (data.urgent) {
        setUrgentBanner(data.message ?? "Call the nurse now");
      } else {
        setEscalatedNote(data.message ?? "Sent to the ward nurse. Reply will appear here.");
      }
      setQuestionText("");
    } catch {
      setAskError("Network error. Please call the ward nurse directly.");
    } finally {
      setAsking(false);
    }
  }

  async function startVoiceQuestion() {
    setAskError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setAskError("Microphone unavailable. Type your question below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        const type = recorder.mimeType || mime || "audio/webm";
        const ext = type.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(chunksRef.current, { type });
        const formData = new FormData();
        formData.append("audio", new File([blob], `question.${ext}`, { type }));
        formData.append("language", activeLanguage);
        void submitAskPayload(formData, false);
      };
      recorder.start();
      setRecording(true);
      timerRef.current = window.setTimeout(() => {
        if (recorderRef.current?.state !== "inactive") recorderRef.current?.stop();
      }, MAX_RECORDING_SECONDS * 1000);
    } catch {
      setAskError("Allow mic permission or type your question below.");
    }
  }

  function stopVoiceQuestion() {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 p-4 pb-32">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-[#475569]">
            Sanjeevani Bedside Guide
          </p>
          <h1 className="text-2xl font-bold text-[#0F172A]">Bed {bedNumber}</h1>
        </div>
        <Badge variant={guides.length > 0 ? "given" : "prescribed"} className="px-3 py-1 text-xs">
          {guides.length > 0 ? "Doctor approved" : "Pending review"}
        </Badge>
      </header>

      {guides.length > 0 ? (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Approved languages">
          {FIXED_PILL_ORDER.filter((pill) =>
            guides.some((g) => g.language === pill.code),
          ).map((pill) => (
            <button
              key={pill.code}
              type="button"
              role="tab"
              aria-selected={activeLanguage === pill.code}
              disabled={recording}
              onClick={() => switchLanguage(pill.code)}
              className={cn(
                "min-h-[48px] rounded-full border px-5 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                activeLanguage === pill.code
                  ? "border-[#0B5CAD] bg-[#0B5CAD] text-white"
                  : "border-[#CBD5E1] bg-white text-[#0F172A]",
              )}
            >
              {pill.label}
            </button>
          ))}
          {guides
            .filter((g) => !FIXED_PILL_ORDER.some((p) => p.code === g.language))
            .map((g) => (
              <button
                key={g.language}
                type="button"
                role="tab"
                aria-selected={activeLanguage === g.language}
                disabled={recording}
                onClick={() => switchLanguage(g.language)}
                className={cn(
                  "min-h-[48px] rounded-full border px-5 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                  activeLanguage === g.language
                    ? "border-[#0B5CAD] bg-[#0B5CAD] text-white"
                    : "border-[#CBD5E1] bg-white text-[#0F172A]",
                )}
              >
                {LANGUAGE_LABELS[g.language]}
              </button>
            ))}
        </div>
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

      {activeGuide ? (
        <>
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
        </>
      ) : (
        <Card className="border-[#CBD5E1] bg-white">
          <CardHeader>
            <CardTitle>No approved guide yet</CardTitle>
          </CardHeader>
          <CardContent className="text-base text-[#475569]">
            The doctor has not approved instructions for this bed yet. You can still ask the nurse
            below.
          </CardContent>
        </Card>
      )}

      {instantAnswer ? (
        <Alert className="border-[#047857] bg-[#D1FAE5] text-[#065F46]">
          <Volume2 className="h-5 w-5 text-[#065F46]" aria-hidden="true" />
          <AlertTitle className="font-bold text-[#065F46]">From approved instructions</AlertTitle>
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
          <Input
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder="Or type a question..."
            className="h-[56px] flex-1 rounded-[10px] border-[#CBD5E1] text-base"
            disabled={asking || recording}
          />
          <Button
            type="button"
            disabled={asking || recording || !questionText.trim()}
            onClick={() =>
              void submitAskPayload(
                JSON.stringify({ text: questionText, language: activeLanguage }),
                true,
              )
            }
            className="h-[56px] w-[56px] shrink-0 rounded-[10px] bg-[#0F3D6E] text-white"
            aria-label="Send question"
          >
            {asking ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
