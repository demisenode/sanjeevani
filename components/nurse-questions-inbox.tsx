"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertOctagon, CheckCircle2, Loader2, MessageSquare, Send } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
import { formatDateTimeIST } from "@/lib/orders";

export interface InboxQuestion {
  id: string;
  patient_id: string;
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

interface NurseQuestionsInboxProps {
  questions: InboxQuestion[];
}

export function NurseQuestionsInbox({ questions }: NurseQuestionsInboxProps) {
  const router = useRouter();
  useRealtimeRefresh(["questions"], "nurse-questions-inbox");

  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastSent, setLastSent] = useState<{
    id: string;
    translated: string;
    backTranslation: string;
  } | null>(null);

  const urgentOpen = questions.filter((q) => q.status === "open" && q.urgent);

  async function sendReply(questionId: string) {
    const replyEn = (draftReplies[questionId] ?? "").trim();
    if (!replyEn) {
      setError("Type a short reply in English first.");
      return;
    }

    setError(null);
    setSendingId(questionId);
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
      });
      setDraftReplies((prev) => ({ ...prev, [questionId]: "" }));
      router.refresh();
    } catch {
      setError("Network error while sending reply.");
    } finally {
      setSendingId(null);
    }
  }

  return (
    <Card className="border-[#CBD5E1]">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquare className="h-5 w-5 text-[#0B5CAD]" aria-hidden="true" />
              Family questions inbox
            </CardTitle>
            <CardDescription>
              Updates live via Realtime. Replies are translated, back-translated for verification,
              and spoken on the family phone.
            </CardDescription>
          </div>
          <Badge variant={urgentOpen.length > 0 ? "overdue" : "neutral"}>
            {questions.filter((q) => q.status === "open").length} open
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {urgentOpen.length > 0 ? (
          <Alert className="border-[#B91C1C] bg-[#FEE2E2] text-[#991B1B]">
            <AlertOctagon className="h-5 w-5 text-[#991B1B]" aria-hidden="true" />
            <AlertTitle className="font-bold text-[#991B1B]">
              {urgentOpen.length} urgent family alert(s) — respond at bedside immediately
            </AlertTitle>
            <AlertDescription className="text-sm text-[#991B1B]">
              Beds: {Array.from(new Set(urgentOpen.map((q) => `Bed ${q.bed_number}`))).join(", ")}
            </AlertDescription>
          </Alert>
        ) : null}

        {error ? (
          <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {lastSent ? (
          <Alert className="border-[#047857] bg-[#D1FAE5] text-[#065F46]">
            <CheckCircle2 className="h-4 w-4 text-[#065F46]" aria-hidden="true" />
            <AlertTitle className="text-sm font-bold text-[#065F46]">
              Reply sent with back-translation
            </AlertTitle>
            <AlertDescription className="mt-1 space-y-1 text-xs text-[#065F46]">
              <p>
                <strong>Sent:</strong> {lastSent.translated}
              </p>
              <p>
                <strong>Back-translation:</strong> {lastSent.backTranslation}
              </p>
            </AlertDescription>
          </Alert>
        ) : null}

        {questions.length === 0 ? (
          <p className="text-sm text-[#475569]">No family questions yet.</p>
        ) : (
          <ul className="space-y-3">
            {questions.map((q) => (
              <li
                key={q.id}
                className={
                  q.urgent && q.status === "open"
                    ? "space-y-3 rounded-[14px] border-2 border-[#B91C1C] bg-[#FEE2E2]/40 p-4"
                    : "space-y-3 rounded-[14px] border border-[#CBD5E1] bg-white p-4"
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-[#0F172A]">
                        Bed {q.bed_number}
                      </span>
                      {q.urgent ? (
                        <Badge variant="overdue" className="gap-1">
                          <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                          Urgent
                        </Badge>
                      ) : null}
                      <Badge variant={q.status === "answered" ? "given" : "prescribed"}>
                        {q.status === "answered" ? "Answered" : "Open"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[#0F172A]">{q.english_text}</p>
                    {q.original_text !== q.english_text ? (
                      <p className="mt-0.5 text-xs text-[#475569]">Original: {q.original_text}</p>
                    ) : null}
                  </div>
                  <span className="text-xs text-[#475569]">
                    {formatDateTimeIST(q.created_at)} IST
                  </span>
                </div>

                {q.status === "answered" ? (
                  <div className="space-y-1 rounded-[10px] border border-[#047857]/30 bg-[#D1FAE5]/40 p-3 text-xs text-[#065F46]">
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
                ) : (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <Textarea
                      rows={2}
                      value={draftReplies[q.id] ?? ""}
                      onChange={(e) =>
                        setDraftReplies((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Write a clear English reply (auto-translated & spoken)..."
                      className="min-h-[52px] flex-1 rounded-[10px] border-[#CBD5E1] bg-white text-sm"
                    />
                    <Button
                      type="button"
                      disabled={sendingId === q.id}
                      onClick={() => void sendReply(q.id)}
                      className="h-[52px] gap-2 rounded-[10px] bg-[#0B5CAD] px-5 text-sm font-semibold text-white hover:bg-[#094A8C]"
                    >
                      {sendingId === q.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-4 w-4" aria-hidden="true" />
                      )}
                      Reply
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
