"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, MessageSquare, MessageSquarePlus, Pencil, Send, Sparkles, Stethoscope, X } from "lucide-react";
import { DictateButton } from "@/components/reception/dictate-button";
import { SectionTabs } from "@/components/section-tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTimeIST } from "@/lib/orders";
import {
  QUERY_CATEGORIES,
  QUERY_CATEGORY_LABELS,
  QUERY_STATUS_LABELS,
  canTransitionQuery,
  createQuerySchema,
  queryActionSchema,
  updateQuerySchema,
  type QueryCategory,
  type QueryStatus,
} from "@/lib/reception";
import {
  triageQueryRequestSchema,
  type QueryTriageSuggestion,
} from "@/lib/reception-ai";

export interface ReceptionQueryRow {
  id: string;
  admission_id: string | null;
  admission_label: string | null;
  category: string;
  note: string;
  caller_name: string | null;
  caller_phone: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  status: string;
  outcome_note: string | null;
  created_by_name: string;
  created_at: string;
  updated_at: string;
  resolved_by_name: string | null;
  resolved_at: string | null;
  referred_by_name: string | null;
  referred_at: string | null;
}

export interface QueryAdmissionOption {
  id: string;
  label: string;
}

export interface ReceptionistOption {
  id: string;
  full_name: string;
}

interface ReceptionQueriesProps {
  queries: ReceptionQueryRow[];
  admissions: QueryAdmissionOption[];
  receptionists: ReceptionistOption[];
}

function statusBadge(status: string) {
  if (status === "resolved") return <Badge variant="given">Resolved</Badge>;
  if (status === "referred_clinical") return <Badge variant="dispensed">Referred to clinical</Badge>;
  return <Badge variant="prescribed">Open</Badge>;
}

export function ReceptionQueries({
  queries,
  admissions,
  receptionists,
}: ReceptionQueriesProps) {
  useRealtimeRefresh(
    ["reception_queries", "admissions"],
    "reception-queries-updates",
  );
  const router = useRouter();
  const [category, setCategory] = useState<QueryCategory>("general");
  const [note, setNote] = useState("");
  const [admissionId, setAdmissionId] = useState("");
  const [callerName, setCallerName] = useState("");
  const [callerPhone, setCallerPhone] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [creating, setCreating] = useState(false);
  const [triaging, setTriaging] = useState(false);
  const [triageSuggestion, setTriageSuggestion] = useState<QueryTriageSuggestion | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);
  const triageReqIdRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | QueryStatus>("all");
  const [section, setSection] = useState<"queue" | "new">("queue");
  const [search, setSearch] = useState("");
  const [semanticIds, setSemanticIds] = useState<string[] | null>(null);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<QueryCategory>("general");
  const [editNote, setEditNote] = useState("");
  const [editAdmissionId, setEditAdmissionId] = useState("");
  const [editCallerName, setEditCallerName] = useState("");
  const [editCallerPhone, setEditCallerPhone] = useState("");
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [actionTarget, setActionTarget] = useState<{
    id: string;
    kind: "resolve" | "refer";
  } | null>(null);
  const [actionNote, setActionNote] = useState("");

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const base = queries.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (semanticIds) return semanticIds.includes(row.id);
      if (!query) return true;
      return (
        row.note.toLowerCase().includes(query) ||
        row.caller_name?.toLowerCase().includes(query) ||
        row.caller_phone?.toLowerCase().includes(query) ||
        row.admission_label?.toLowerCase().includes(query) ||
        row.assignee_name?.toLowerCase().includes(query)
      );
    });
    if (!semanticIds) return base;
    const rank = new Map(semanticIds.map((id, idx) => [id, idx]));
    return base.sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
  }, [queries, statusFilter, search, semanticIds]);

  async function runSemanticSearch() {
    const q = search.trim();
    if (q.length < 2) {
      toast.error("Enter at least 2 characters for semantic search.");
      return;
    }
    setSemanticLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/reception/queries/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, limit: 15 }),
      });
      const payload = (await response.json()) as {
        matches?: { id: string; score: number }[];
        error?: string;
      };
      if (!response.ok || !payload.matches) {
        const msg = payload.error ?? "Semantic search unavailable. Use keyword search instead.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setSemanticIds(payload.matches.map((m) => m.id));
      toast.success(
        `Found ${payload.matches.length} semantic match${payload.matches.length === 1 ? "" : "es"} via Sarvam Embeddings.`,
      );
    } catch {
      const msg = "Network error during semantic search.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSemanticLoading(false);
    }
  }

  async function runTriageSuggestion() {
    setTriageError(null);
    setTriageSuggestion(null);
    const parsed = triageQueryRequestSchema.safeParse({ note });
    if (!parsed.success) {
      setTriageError(parsed.error.issues[0]?.message ?? "Enter a query note first.");
      return;
    }
    const reqId = triageReqIdRef.current + 1;
    triageReqIdRef.current = reqId;
    setTriaging(true);
    try {
      const response = await fetch("/api/reception/queries/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        suggestion?: QueryTriageSuggestion;
        error?: string;
      };
      if (triageReqIdRef.current !== reqId) return;
      if (!response.ok || !payload.ok || !payload.suggestion) {
        const msg = payload.error ?? "Sarvam Prism is unavailable. Select a category manually.";
        setTriageError(msg);
        return;
      }
      setTriageSuggestion(payload.suggestion);
    } catch {
      if (triageReqIdRef.current !== reqId) return;
      setTriageError("Network error while contacting Sarvam Prism. Select a category manually.");
    } finally {
      if (triageReqIdRef.current === reqId) {
        setTriaging(false);
      }
    }
  }

  async function createQuery() {
    setError(null);
    triageReqIdRef.current += 1;
    setTriaging(false);
    const parsed = createQuerySchema.safeParse({
      category,
      note,
      admissionId: admissionId || null,
      callerName,
      callerPhone,
      assigneeId: assigneeId || null,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check query fields.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/reception/queries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not create query.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Front-desk query created.");
      setNote("");
      setCallerName("");
      setCallerPhone("");
      setAdmissionId("");
      setAssigneeId("");
      setTriageSuggestion(null);
      setTriageError(null);
      router.refresh();
    } catch {
      setError("Network error while creating query.");
      toast.error("Network error while creating query.");
    } finally {
      setCreating(false);
    }
  }

  function startEdit(row: ReceptionQueryRow) {
    setError(null);
    setEditingId(row.id);
    setEditCategory(
      (QUERY_CATEGORIES as readonly string[]).includes(row.category)
        ? (row.category as QueryCategory)
        : "general",
    );
    setEditNote(row.note);
    setEditAdmissionId(row.admission_id ?? "");
    setEditCallerName(row.caller_name ?? "");
    setEditCallerPhone(row.caller_phone ?? "");
    setEditAssigneeId(row.assignee_id ?? "");
  }

  async function saveEdit(queryId: string) {
    setError(null);
    const parsed = updateQuerySchema.safeParse({
      category: editCategory,
      note: editNote,
      admissionId: editAdmissionId || null,
      callerName: editCallerName,
      callerPhone: editCallerPhone,
      assigneeId: editAssigneeId || null,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check query fields.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setBusyId(queryId);
    try {
      const response = await fetch(`/api/reception/queries/${queryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not update query.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success("Query updated.");
      setEditingId(null);
      router.refresh();
    } catch {
      setError("Network error while updating query.");
      toast.error("Network error while updating query.");
    } finally {
      setBusyId(null);
    }
  }

  async function submitAction() {
    if (!actionTarget) return;
    setError(null);
    const parsed = queryActionSchema.safeParse({ note: actionNote });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Note is required.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setBusyId(actionTarget.id);
    try {
      const response = await fetch(
        `/api/reception/queries/${actionTarget.id}/${actionTarget.kind}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
        },
      );
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not update query.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        actionTarget.kind === "resolve" ? "Query resolved." : "Query referred to clinical team.",
      );
      setActionTarget(null);
      setActionNote("");
      router.refresh();
    } catch {
      setError("Network error while updating query.");
      toast.error("Network error while updating query.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5 pb-10">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
          Front-desk queries
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          Standalone reception tickets shared across all receptionists. Clinical referrals never
          enter the family question inbox. Optional Sarvam Prism suggestions are draft-only;
          staff confirm before saving.
        </p>
      </div>

      <SectionTabs
        ariaLabel="Reception query sections"
        value={section}
        onValueChange={setSection}
        items={[
          {
            value: "queue",
            label: "Queue",
            icon: MessageSquare,
            count: queries.filter((q) => q.status === "open").length,
          },
          {
            value: "new",
            label: "New query",
            icon: MessageSquarePlus,
          },
        ]}
      />

      {section === "new" ? (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquarePlus className="h-5 w-5 text-brand" aria-hidden="true" />
            New query ticket
          </CardTitle>
          <CardDescription>Category and note are required.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="query-category">Category</Label>
              <select
                id="query-category"
                value={category}
                onChange={(event) => setCategory(event.target.value as QueryCategory)}
                className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
              >
                {QUERY_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {QUERY_CATEGORY_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="query-assignee">Assignee (optional)</Label>
              <select
                id="query-assignee"
                value={assigneeId}
                onChange={(event) => setAssigneeId(event.target.value)}
                className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
              >
                <option value="">Unassigned</option>
                {receptionists.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="query-admission">Linked stay (optional)</Label>
              <select
                id="query-admission"
                value={admissionId}
                onChange={(event) => setAdmissionId(event.target.value)}
                className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
              >
                <option value="">No linked stay</option>
                {admissions.map((admission) => (
                  <option key={admission.id} value={admission.id}>
                    {admission.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="query-caller">Caller name</Label>
                <Input
                  id="query-caller"
                  value={callerName}
                  onChange={(event) => setCallerName(event.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="query-phone">Caller phone</Label>
                <Input
                  id="query-phone"
                  value={callerPhone}
                  onChange={(event) => setCallerPhone(event.target.value)}
                  placeholder="Optional"
                />
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="query-note">Note</Label>
                <DictateButton
                  target="query"
                  label="Dictate note"
                  disabled={creating || triaging}
                  onResult={(res) => {
                    const spoken = (res.text || res.transcript).trim();
                    if (!spoken) {
                      toast.error("No speech detected. Type the note manually.");
                      return;
                    }
                    setNote((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
                    setTriageSuggestion(null);
                    setTriageError(null);
                    if (res.degraded) {
                      toast.info("Inserted raw transcript (cleanup skipped). Review before saving.");
                    } else {
                      toast.success("Voice note added (draft). Review before saving.");
                    }
                  }}
                />
              </div>
              <Textarea
                id="query-note"
                rows={3}
                value={note}
                onChange={(event) => {
                  setNote(event.target.value);
                  if (triageSuggestion || triageError) {
                    setTriageSuggestion(null);
                    setTriageError(null);
                  }
                  if (triaging) {
                    triageReqIdRef.current += 1;
                    setTriaging(false);
                  }
                }}
                placeholder="What did the family or visitor ask at the desk?"
              />
            </div>
          </div>

          {triageError ? (
            <Alert variant="destructive">
              <AlertDescription>{triageError}</AlertDescription>
            </Alert>
          ) : null}

          {triageSuggestion ? (
            <div
              role="status"
              aria-live="polite"
              className="space-y-2 rounded-[14px] border border-brand/25 bg-primary-soft p-3.5 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
                  <span className="font-semibold text-ink">Sarvam Prism suggestion (draft)</span>
                  <Badge variant="neutral">
                    Urgency: {triageSuggestion.urgencyLabel}
                  </Badge>
                  {triageSuggestion.shouldReferClinical ? (
                    <Badge variant="overdue">
                      Consider clinical referral ({Math.round(triageSuggestion.referProbability * 100)}%)
                    </Badge>
                  ) : null}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCategory(triageSuggestion.category)}
                  className="bg-surface"
                >
                  Apply category
                </Button>
              </div>
              <p className="text-ink">
                Suggested category:{" "}
                <span className="font-semibold">
                  {QUERY_CATEGORY_LABELS[triageSuggestion.category]}
                </span>{" "}
                <span className="text-muted-foreground tabular-nums">
                  ({Math.round(triageSuggestion.categoryProbability * 100)}% probability ·{" "}
                  {Math.round(triageSuggestion.categoryConfidence * 100)}% confidence)
                </span>
              </p>
              <p className="text-xs text-muted-foreground">
                Clinical referral likelihood:{" "}
                <span className="tabular-nums">
                  {Math.round(triageSuggestion.referProbability * 100)}%
                </span>
                . Review carefully before creating or referring.
              </p>
            </div>
          ) : null}

          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={creating || triaging}
              onClick={() => void createQuery()}
            >
              {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {creating ? "Creating…" : "Create query"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={triaging || creating}
              onClick={() => void runTriageSuggestion()}
            >
              {triaging ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
              )}
              {triaging ? "Checking…" : "Suggest category (Prism)"}
            </Button>
          </div>
        </CardContent>
      </Card>
      ) : null}

      {section === "queue" ? (
      <>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value as "all" | QueryStatus)}
          className="min-h-[48px] rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
        >
          <option value="all">All statuses</option>
          {(["open", "resolved", "referred_clinical"] as const).map((status) => (
            <option key={status} value={status}>
              {QUERY_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
        <Input
          aria-label="Search queries"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            if (semanticIds) setSemanticIds(null);
          }}
          placeholder="Search note, caller, patient, assignee"
        />
        <Button
          type="button"
          variant="outline"
          disabled={semanticLoading || search.trim().length < 2}
          onClick={() => void runSemanticSearch()}
          className="min-h-[48px] shrink-0"
        >
          {semanticLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" />
          )}
          {semanticLoading ? "Searching…" : "Smart search"}
        </Button>
        {semanticIds ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSemanticIds(null)}
            className="min-h-[48px] shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Clear AI rank
          </Button>
        ) : null}
      </div>

      {semanticLoading ? (
        <ul className="space-y-3" aria-busy="true" aria-label="Searching queries">
          {[0, 1, 2].map((i) => (
            <li key={i}>
              <Card>
                <CardContent className="space-y-3 p-4">
                  <div className="flex gap-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                  </div>
                  <Skeleton className="h-5 w-4/5 rounded-[8px]" />
                  <Skeleton className="h-3.5 w-2/5 rounded-[8px]" />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-sm text-muted-foreground">
            No front-desk queries match.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {filtered.map((row) => {
            const isEditing = editingId === row.id;
            const isActionTarget = actionTarget?.id === row.id;
            const busy = busyId === row.id;
            const isOpen = canTransitionQuery(row.status, "resolve");
            return (
              <li key={row.id}>
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {statusBadge(row.status)}
                          <Badge variant="neutral">
                            {QUERY_CATEGORY_LABELS[row.category as QueryCategory] ?? row.category}
                          </Badge>
                          {row.assignee_name ? (
                            <span className="text-xs font-semibold text-muted-foreground">
                              Assigned: {row.assignee_name}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">Unassigned</span>
                          )}
                        </div>
                        <p className="mt-2 text-base font-medium whitespace-pre-line [overflow-wrap:anywhere] text-ink">
                          {row.note}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <span>Created by {row.created_by_name}</span>
                          <span>{formatDateTimeIST(row.created_at)} IST</span>
                          {row.admission_label ? <span>{row.admission_label}</span> : null}
                          {row.caller_name || row.caller_phone ? (
                            <span>
                              Caller: {[row.caller_name, row.caller_phone].filter(Boolean).join(" · ")}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {row.status !== "open" ? (
                      <div className="rounded-[12px] border border-border-soft bg-canvas p-3 text-sm">
                        <p className="font-semibold text-ink">
                          {QUERY_STATUS_LABELS[row.status as QueryStatus]}
                        </p>
                        {row.outcome_note ? (
                          <p className="mt-1 [overflow-wrap:anywhere] text-ink">{row.outcome_note}</p>
                        ) : null}
                        <p className="mt-1 text-xs text-muted-foreground">
                          {row.status === "resolved" && row.resolved_at
                            ? `${row.resolved_by_name ?? "Staff"} · ${formatDateTimeIST(row.resolved_at)} IST`
                            : null}
                          {row.status === "referred_clinical" && row.referred_at
                            ? `${row.referred_by_name ?? "Staff"} · ${formatDateTimeIST(row.referred_at)} IST`
                            : null}
                        </p>
                      </div>
                    ) : null}

                    {isEditing ? (
                      <div className="space-y-3 rounded-[14px] border border-border bg-canvas p-3.5">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1.5">
                            <Label htmlFor={`edit-category-${row.id}`}>Category</Label>
                            <select
                              id={`edit-category-${row.id}`}
                              value={editCategory}
                              onChange={(event) =>
                                setEditCategory(event.target.value as QueryCategory)
                              }
                              className="min-h-[44px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
                            >
                              {QUERY_CATEGORIES.map((value) => (
                                <option key={value} value={value}>
                                  {QUERY_CATEGORY_LABELS[value]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`edit-assignee-${row.id}`}>Assignee</Label>
                            <select
                              id={`edit-assignee-${row.id}`}
                              value={editAssigneeId}
                              onChange={(event) => setEditAssigneeId(event.target.value)}
                              className="min-h-[44px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
                            >
                              <option value="">Unassigned</option>
                              {receptionists.map((person) => (
                                <option key={person.id} value={person.id}>
                                  {person.full_name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor={`edit-admission-${row.id}`}>Linked stay</Label>
                            <select
                              id={`edit-admission-${row.id}`}
                              value={editAdmissionId}
                              onChange={(event) => setEditAdmissionId(event.target.value)}
                              className="min-h-[44px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
                            >
                              <option value="">No linked stay</option>
                              {admissions.map((admission) => (
                                <option key={admission.id} value={admission.id}>
                                  {admission.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`edit-caller-${row.id}`}>Caller name</Label>
                            <Input
                              id={`edit-caller-${row.id}`}
                              value={editCallerName}
                              onChange={(event) => setEditCallerName(event.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label htmlFor={`edit-phone-${row.id}`}>Caller phone</Label>
                            <Input
                              id={`edit-phone-${row.id}`}
                              value={editCallerPhone}
                              onChange={(event) => setEditCallerPhone(event.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5 sm:col-span-2">
                            <Label htmlFor={`edit-note-${row.id}`}>Note</Label>
                            <Textarea
                              id={`edit-note-${row.id}`}
                              rows={3}
                              value={editNote}
                              onChange={(event) => setEditNote(event.target.value)}
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void saveEdit(row.id)}
                          >
                            {busy ? "Saving…" : "Save changes"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => setEditingId(null)}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => startEdit(row)}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        {isOpen ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setError(null);
                                setActionTarget({ id: row.id, kind: "resolve" });
                                setActionNote("");
                              }}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Resolve
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setError(null);
                                setActionTarget({ id: row.id, kind: "refer" });
                                setActionNote("");
                              }}
                            >
                              <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />
                              Refer to clinical
                            </Button>
                          </>
                        ) : null}
                      </div>
                    )}

                    {isActionTarget ? (
                      <div className="space-y-2 rounded-[14px] border border-border bg-canvas p-3.5">
                        <Label htmlFor={`action-note-${row.id}`}>
                          {actionTarget.kind === "resolve"
                            ? "Resolution note (required)"
                            : "Referral note (required)"}
                        </Label>
                        <Textarea
                          id={`action-note-${row.id}`}
                          rows={2}
                          value={actionNote}
                          onChange={(event) => setActionNote(event.target.value)}
                          placeholder={
                            actionTarget.kind === "resolve"
                              ? "How was the query resolved?"
                              : "Summarize the non-clinical referral for the clinical desk"
                          }
                        />
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => void submitAction()}
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            {busy
                              ? "Saving…"
                              : actionTarget.kind === "resolve"
                                ? "Confirm resolution"
                                : "Confirm referral"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => {
                              setActionTarget(null);
                              setActionNote("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      </>
      ) : null}
    </div>
  );
}
