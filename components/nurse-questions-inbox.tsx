"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Languages,
  Loader2,
  MessageSquare,
  Pencil,
  Send,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import { formatDateTimeIST } from "@/lib/orders";

export interface InboxQuestion {
  id: string;
  admission_id: string;
  bed_number: string;
  language: string | null;
  original_text: string;
  english_text: string;
  urgent: boolean;
  status: string;
  reply_en: string | null;
  reply_translated: string | null;
  reply_back_translation: string | null;
  created_at: string;
  replied_at: string | null;
}

interface ReplyPreview {
  language: string;
  translated: string;
  backTranslation: string;
  /** Draft revision this preview belongs to; edits bump the revision and invalidate it. */
  revision: number;
}

interface NurseQuestionsInboxProps {
  questions: InboxQuestion[];
}

export function NurseQuestionsInbox({ questions }: NurseQuestionsInboxProps) {
  const router = useRouter();

  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [previews, setPreviews] = useState<Record<string, ReplyPreview>>({});
  const [previewingIds, setPreviewingIds] = useState<Set<string>>(() => new Set());
  const [sendingIds, setSendingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<{
    id: string;
    translated: string;
    backTranslation: string;
    audioWarning: string | null;
  } | null>(null);

  // Per-question draft revisions and in-flight sends. Refs guard against stale async responses
  // and double-clicks before React state has flushed.
  const revisionsRef = useRef<Record<string, number>>({});
  const sendingRef = useRef<Set<string>>(new Set());

  const urgentOpen = questions.filter((q) => q.status === "open" && q.urgent);

  function bumpRevision(questionId: string): number {
    const next = (revisionsRef.current[questionId] ?? 0) + 1;
    revisionsRef.current[questionId] = next;
    return next;
  }

  function clearPreview(questionId: string) {
    setPreviews((prev) => {
      if (!(questionId in prev)) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  }

  function setInFlight(
    setter: Dispatch<SetStateAction<Set<string>>>,
    questionId: string,
    active: boolean,
  ) {
    setter((prev) => {
      if (active ? prev.has(questionId) : !prev.has(questionId)) return prev;
      const next = new Set(prev);
      if (active) next.add(questionId);
      else next.delete(questionId);
      return next;
    });
  }

  async function requestPreview(questionId: string) {
    if (previewingIds.has(questionId) || sendingIds.has(questionId)) return;
    const replyEn = (draftReplies[questionId] ?? "").trim();
    if (!replyEn) {
      setError("Type a short reply in English first.");
      return;
    }
    const revision = revisionsRef.current[questionId] ?? 0;

    setError(null);
    setInFlight(setPreviewingIds, questionId, true);
    try {
      const response = await fetch(`/api/questions/${questionId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replyEn, preview: true }),
      });
      const data = (await response.json()) as {
        language?: string;
        replyTranslated?: string;
        replyBackTranslation?: string;
        error?: string;
      };
      // Draft changed while the preview was pending: discard the stale translation.
      if ((revisionsRef.current[questionId] ?? 0) !== revision) return;
      if (!response.ok || !data.replyTranslated) {
        setError(data.error ?? "Could not translate reply. Reply not sent.");
        return;
      }
      setPreviews((prev) => ({
        ...prev,
        [questionId]: {
          language: data.language ?? "en-IN",
          translated: data.replyTranslated ?? replyEn,
          backTranslation: data.replyBackTranslation ?? data.replyTranslated ?? replyEn,
          revision,
        },
      }));
    } catch {
      if ((revisionsRef.current[questionId] ?? 0) === revision) {
        setError("Network error while translating reply.");
      }
    } finally {
      setInFlight(setPreviewingIds, questionId, false);
    }
  }

  async function sendReply(questionId: string) {
    if (sendingRef.current.has(questionId)) return;
    const replyEn = (draftReplies[questionId] ?? "").trim();
    if (!replyEn) {
      setError("Type a short reply in English first.");
      return;
    }
    const revision = revisionsRef.current[questionId] ?? 0;
    const preview = previews[questionId];
    if (!preview || preview.revision !== revision) {
      setError("Preview the translation and back-translation of the current reply before sending.");
      return;
    }

    setError(null);
    sendingRef.current.add(questionId);
    setInFlight(setSendingIds, questionId, true);
    try {
      const response = await fetch(`/api/questions/${questionId}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replyEn }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        replyTranslated?: string;
        replyBackTranslation?: string;
        audioWarning?: string | null;
        error?: string;
      };
      if (!response.ok) {
        setError(data.error ?? "Could not send reply.");
        return;
      }
      setLastSent({
        id: questionId,
        translated: data.replyTranslated ?? "",
        backTranslation: data.replyBackTranslation ?? "",
        audioWarning: data.audioWarning ?? null,
      });
      bumpRevision(questionId);
      setDraftReplies((prev) => ({ ...prev, [questionId]: "" }));
      clearPreview(questionId);
      router.refresh();
    } catch {
      setError("Network error while sending reply.");
    } finally {
      sendingRef.current.delete(questionId);
      setInFlight(setSendingIds, questionId, false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-brand" aria-hidden="true" />
              Family questions inbox
            </CardTitle>
            <CardDescription>
              Updates live via Realtime. Replies are translated, back-translated for your check,
              then sent and spoken on the family phone.
            </CardDescription>
          </div>
          <Badge variant={urgentOpen.length > 0 ? "overdue" : "neutral"} className="font-mono tabular-nums">
            {questions.filter((q) => q.status === "open").length} open
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {urgentOpen.length > 0 ? (
          <Alert className="border-danger-solid bg-danger-bg text-danger-ink">
            <AlertOctagon className="h-5 w-5 text-danger-ink" aria-hidden="true" />
            <AlertTitle className="font-bold text-danger-ink">
              {urgentOpen.length} urgent family alert(s) — respond at bedside immediately
            </AlertTitle>
            <AlertDescription className="text-sm text-danger-ink">
              Beds: {Array.from(new Set(urgentOpen.map((q) => `Bed ${q.bed_number}`))).join(", ")}
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert className="border-danger-border bg-danger-bg text-danger-ink">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {lastSent ? (
          <Alert
            className={
              lastSent.audioWarning
                ? "border-warn-ink bg-warn-bg text-warn-ink"
                : "border-success-solid bg-success-bg text-success-ink"
            }
          >
            {lastSent.audioWarning ? (
              <AlertTriangle className="h-4 w-4 text-warn-ink" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-success-ink" aria-hidden="true" />
            )}
            <AlertTitle className="text-sm font-bold">
              {lastSent.audioWarning
                ? "Reply sent as text — audio unavailable"
                : "Reply sent with back-translation"}
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-1 text-xs">
              <p>
                <strong>Sent:</strong> {lastSent.translated}
              </p>
              <p>
                <strong>Back-translation:</strong> {lastSent.backTranslation}
              </p>
              {lastSent.audioWarning ? <p>{lastSent.audioWarning}</p> : null}
            </AlertDescription>
          </Alert>
        ) : null}

        {questions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No family questions yet.</p>
        ) : (
          <ul className="space-y-3">
            {questions.map((q) => {
              const preview = previews[q.id];
              return (
                <li
                  key={q.id}
                  className={
                    q.urgent && q.status === "open"
                      ? "space-y-3 rounded-[18px] border border-danger-border bg-danger-wash p-4"
                      : "space-y-3 rounded-[18px] border border-border-soft bg-canvas p-4"
                  }
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-ink">
                          Bed {q.bed_number}
                        </span>
                        {q.urgent ? (
                          <Badge variant="overdue" className="gap-1">
                            <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                            Urgent
                          </Badge>
                        ) : null}
                        <Badge
                          variant={
                            q.status === "answered"
                              ? "given"
                              : q.status === "closed"
                                ? "neutral"
                                : "prescribed"
                          }
                        >
                          {q.status === "answered"
                            ? "Answered"
                            : q.status === "closed"
                              ? "Closed"
                              : "Open"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm font-medium [overflow-wrap:anywhere] text-ink">
                        {q.english_text}
                      </p>
                      {q.original_text !== q.english_text ? (
                        <p className="mt-0.5 text-xs [overflow-wrap:anywhere] text-muted-foreground">
                          Original: {q.original_text}
                        </p>
                      ) : null}
                    </div>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      {formatDateTimeIST(q.created_at)} IST
                    </span>
                  </div>

                  {q.status === "closed" ? (
                    <div className="space-y-1 rounded-[10px] border border-border bg-muted-surface p-3 text-xs text-muted-foreground">
                      <p className="font-semibold text-ink">Closed at discharge</p>
                      <p>
                        This question was closed when the stay ended and cannot be replied to.
                      </p>
                    </div>
                  ) : q.status === "answered" ? (
                    <div className="space-y-1 rounded-[10px] border border-success-solid/30 bg-success-bg/40 p-3 text-xs text-success-ink">
                      <p>
                        <strong>Your reply (EN):</strong> {q.reply_en}
                      </p>
                      {q.reply_translated && q.reply_translated !== q.reply_en ? (
                        <p>
                          <strong>Translated:</strong> {q.reply_translated}
                        </p>
                      ) : null}
                      {q.reply_back_translation &&
                      q.reply_back_translation !== q.reply_en ? (
                        <p>
                          <strong>Back-translation:</strong> {q.reply_back_translation}
                        </p>
                      ) : null}
                    </div>
                  ) : preview ? (
                    <div className="enter-rise space-y-3 rounded-[10px] border border-border bg-muted-surface p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                        <Languages className="h-4 w-4 text-primary" aria-hidden="true" />
                        Translated to{" "}
                        {LANGUAGE_LABELS[preview.language as SupportedLanguage] ?? preview.language}{" "}
                        — check before sending
                      </div>
                      <div className="space-y-1 text-sm">
                        <p className="font-medium [overflow-wrap:anywhere] text-ink">
                          <span className="text-xs font-semibold text-muted-foreground">
                            Will show on family phone:{" "}
                          </span>
                          {preview.translated}
                        </p>
                        <p className="font-medium [overflow-wrap:anywhere] text-ink">
                          <span className="text-xs font-semibold text-muted-foreground">
                            Back-translation:{" "}
                          </span>
                          {preview.backTranslation}
                        </p>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          type="button"
                          disabled={sendingIds.has(q.id)}
                          onClick={() => void sendReply(q.id)}
                          className="h-[52px] gap-2 bg-success-solid px-5 hover:bg-success-hover"
                        >
                          {sendingIds.has(q.id) ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="h-4 w-4" aria-hidden="true" />
                          )}
                          Send to family
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={sendingIds.has(q.id)}
                          onClick={() => {
                            setError(null);
                            clearPreview(q.id);
                          }}
                          className="h-[52px] gap-2 border-border px-5"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Edit reply
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor={`reply-${q.id}`} className="sr-only">
                          Reply in English for Bed {q.bed_number}
                        </Label>
                        <Textarea
                          id={`reply-${q.id}`}
                          aria-label={`Reply in English for Bed ${q.bed_number}`}
                          rows={2}
                          value={draftReplies[q.id] ?? ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            bumpRevision(q.id);
                            setDraftReplies((prev) => ({ ...prev, [q.id]: value }));
                            clearPreview(q.id);
                          }}
                          placeholder="Write a clear English reply (auto-translated & spoken)..."
                          className="min-h-[52px] border-border bg-white text-base"
                        />
                      </div>
                      <Button
                        type="button"
                        disabled={previewingIds.has(q.id) || sendingIds.has(q.id)}
                        onClick={() => void requestPreview(q.id)}
                        className="h-[52px] gap-2 px-5"
                      >
                        {previewingIds.has(q.id) ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Languages className="h-4 w-4" aria-hidden="true" />
                        )}
                        Preview translation
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
