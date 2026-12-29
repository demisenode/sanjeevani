"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, QrCode, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  formatIstTimestamp,
  readJsonSafe,
  type AdminAuditRow,
  type AdminBedsideLinkRow,
} from "@/lib/admin";

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatMetaValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "string") {
    if (ISO_TIMESTAMP_RE.test(value)) return formatIstTimestamp(value);
    if (UUID_RE.test(value)) return value.slice(0, 8);
    return value;
  }
  if (typeof value === "number") return String(value);
  return "";
}

function summarizeMetadata(metadata: Record<string, unknown>): string | null {
  const keys = Object.keys(metadata);
  if (keys.length === 0) return null;

  if (typeof metadata.old_status === "string" && typeof metadata.new_status === "string") {
    const parts: string[] = [];
    if (typeof metadata.ward === "string") parts.push(metadata.ward);
    if (typeof metadata.label === "string") parts.push(`Bed ${metadata.label}`);
    parts.push(`${metadata.old_status} → ${metadata.new_status}`);
    return parts.join(" · ");
  }

  const source =
    metadata.new_data && typeof metadata.new_data === "object" && !Array.isArray(metadata.new_data)
      ? (metadata.new_data as Record<string, unknown>)
      : metadata;

  const entries = Object.entries(source)
    .filter(([, v]) => v !== null && v !== undefined && (typeof v !== "object" || v === null))
    .slice(0, 4)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${formatMetaValue(v)}`);

  return entries.length > 0 ? entries.join(" · ") : null;
}

export function AdminAuditPanel() {
  const [events, setEvents] = useState<AdminAuditRow[]>([]);
  const [links, setLinks] = useState<AdminBedsideLinkRow[]>([]);
  const [source, setSource] = useState<"all" | "admin" | "reception">("all");
  const [actionFilter, setActionFilter] = useState("");
  const [debouncedAction, setDebouncedAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [revokingHash, setRevokingHash] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  function toggleExpanded(rowKey: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
  }

  useEffect(() => {
    const id = window.setTimeout(() => {
      setDebouncedAction(actionFilter.trim());
    }, 250);
    return () => window.clearTimeout(id);
  }, [actionFilter]);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    setLinksError(null);
    try {
      const params = new URLSearchParams({ source, limit: "50" });
      if (debouncedAction) params.set("action", debouncedAction);
      const [auditRes, linksRes] = await Promise.all([
        fetch(`/api/admin/audit?${params.toString()}`, { cache: "no-store", signal }),
        fetch("/api/admin/bedside-links", { cache: "no-store", signal }),
      ]);
      const [auditBody, linksBody] = await Promise.all([
        readJsonSafe<{ events?: AdminAuditRow[]; error?: string }>(auditRes),
        readJsonSafe<{ links?: AdminBedsideLinkRow[]; error?: string }>(linksRes),
      ]);
      if (signal?.aborted) return;
      if (!auditRes.ok) {
        setError(auditBody?.error ?? `Failed to load audit log (HTTP ${auditRes.status}).`);
      } else {
        setEvents(auditBody?.events ?? []);
      }
      if (!linksRes.ok) {
        setLinksError(linksBody?.error ?? `Failed to load active QR links (HTTP ${linksRes.status}).`);
        setLinks([]);
      } else {
        setLinks(linksBody?.links ?? []);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Network error while loading audit data.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [debouncedAction, source]);

  useEffect(() => {
    const controller = new AbortController();
    const id = window.setTimeout(() => {
      void loadData(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [loadData]);

  async function handleRevokeLink(link: AdminBedsideLinkRow) {
    const reason = window.prompt(
      `Force-revoke bedside QR link for Bed ${link.bedLabel} (${link.ward})? Enter reason:`,
      "Emergency revocation by admin",
    );
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    setRevokingHash(link.tokenHash);
    try {
      const res = await fetch("/api/admin/bedside-links/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tokenHash: link.tokenHash, reason: reason.trim() }),
      });
      const body = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not revoke bedside QR link (HTTP ${res.status}).`);
        return;
      }
      await loadData();
    } catch {
      setError("Network error while revoking bedside QR link.");
    } finally {
      setRevokingHash(null);
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="rounded-[14px] border-border-soft bg-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-ink">
            <QrCode className="h-5 w-5 text-brand" aria-hidden="true" />
            Emergency controls — active bedside QR links
          </CardTitle>
          <CardDescription>
            Non-PII view of active family QR tokens. Revocation is logged to the admin audit timeline.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {linksError ? (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" aria-hidden="true" />
              <AlertDescription>{linksError}</AlertDescription>
            </Alert>
          ) : loading ? (
            <p className="text-sm text-muted-foreground">Loading active bedside QR links...</p>
          ) : links.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active bedside QR links.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {links.map((link) => (
                <div key={link.tokenHash} className="flex items-center justify-between gap-3 rounded-[12px] border border-border-soft p-3">
                  <div>
                    <div className="font-semibold text-ink">Bed {link.bedLabel}</div>
                    <div className="text-xs text-muted-foreground">{link.ward}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">
                      Expires {formatIstTimestamp(link.expiresAt)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={revokingHash === link.tokenHash}
                    onClick={() => void handleRevokeLink(link)}
                  >
                    {revokingHash === link.tokenHash ? "Revoking..." : "Force revoke"}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-[14px] border-border-soft bg-surface">
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg text-ink">
              <ShieldAlert className="h-5 w-5 text-brand" aria-hidden="true" />
              Unified audit timeline
            </CardTitle>
            <CardDescription>Read-only merge of admin and reception audit logs (IST).</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by audit source"
              value={source}
              onChange={(e) => setSource(e.target.value as "all" | "admin" | "reception")}
              className="min-h-[44px] rounded-[10px] border border-input bg-background px-3 text-sm"
            >
              <option value="all">All sources</option>
              <option value="admin">Admin only</option>
              <option value="reception">Reception only</option>
            </select>
            <Input
              aria-label="Filter by action"
              placeholder="Filter action (e.g. staff, bed)..."
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="min-h-[44px] w-60"
            />
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading audit timeline...</p>
          ) : events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No audit events match the current filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border-soft text-xs text-muted-foreground">
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Timestamp (IST)</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Source</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Actor</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Action</th>
                    <th className="whitespace-nowrap py-2.5 pr-4 font-semibold">Target</th>
                    <th className="py-2.5 font-semibold">Reason / Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {events.map((evt) => {
                    const rowKey = `${evt.source}-${evt.id}`;
                    const hasMetadata = Object.keys(evt.metadata).length > 0;
                    const isExpanded = expandedIds.has(rowKey);
                    const formattedTs = formatIstTimestamp(evt.createdAt);
                    const [datePart, timePart] = formattedTs.split(", ");
                    const detailText = evt.reason ?? summarizeMetadata(evt.metadata);

                    return (
                      <FragmentRow
                        key={rowKey}
                        evt={evt}
                        datePart={datePart}
                        timePart={timePart}
                        detailText={detailText}
                        hasMetadata={hasMetadata}
                        isExpanded={isExpanded}
                        onToggle={() => toggleExpanded(rowKey)}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FragmentRow({
  evt,
  datePart,
  timePart,
  detailText,
  hasMetadata,
  isExpanded,
  onToggle,
}: {
  evt: AdminAuditRow;
  datePart: string;
  timePart?: string;
  detailText: string | null;
  hasMetadata: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr className="align-top transition-colors hover:bg-muted/30">
        <td className="whitespace-nowrap py-3 pr-4 text-xs tabular-nums text-muted-foreground">
          <div>{datePart}</div>
          {timePart ? <div className="text-muted-foreground/80">{timePart}</div> : null}
        </td>
        <td className="whitespace-nowrap py-3 pr-4">
          <Badge
            variant={evt.source === "admin" ? "dispensed" : "neutral"}
            className="whitespace-nowrap capitalize"
          >
            {evt.source}
          </Badge>
        </td>
        <td className="whitespace-nowrap py-3 pr-4">
          <div className="font-semibold text-ink">{evt.actorName ?? "Unknown"}</div>
          <div className="text-xs text-muted-foreground">
            {evt.actorRole ?? "—"}
            {evt.actorStaffCode ? ` · ${evt.actorStaffCode}` : ""}
          </div>
        </td>
        <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-ink">{evt.action}</td>
        <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-muted-foreground">
          {evt.targetType}
          {evt.targetId ? `:${evt.targetId.slice(0, 12)}` : ""}
        </td>
        <td className="min-w-[240px] max-w-[380px] py-3 text-xs text-muted-foreground">
          <div className="flex items-start justify-between gap-2">
            <span className="break-words leading-relaxed">{detailText ?? "—"}</span>
            {hasMetadata ? (
              <button
                type="button"
                onClick={onToggle}
                aria-expanded={isExpanded}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-brand hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {isExpanded ? "Hide" : "JSON"}
                {isExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            ) : null}
          </div>
        </td>
      </tr>
      {isExpanded && hasMetadata ? (
        <tr className="bg-muted/20">
          <td colSpan={6} className="px-4 py-3">
            <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-[10px] border border-border-soft bg-background p-3 font-mono text-[11px] leading-relaxed text-ink">
              {JSON.stringify(evt.metadata, null, 2)}
            </pre>
          </td>
        </tr>
      ) : null}
    </>
  );
}
