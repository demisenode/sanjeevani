"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, QrCode, ShieldAlert } from "lucide-react";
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
              <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-border-soft text-muted-foreground">
                    <th className="py-2.5 pr-3 font-semibold">Timestamp (IST)</th>
                    <th className="py-2.5 pr-3 font-semibold">Source</th>
                    <th className="py-2.5 pr-3 font-semibold">Actor</th>
                    <th className="py-2.5 pr-3 font-semibold">Action</th>
                    <th className="py-2.5 pr-3 font-semibold">Target</th>
                    <th className="py-2.5 font-semibold">Reason / Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-soft">
                  {events.map((evt) => (
                    <tr key={`${evt.source}-${evt.id}`}>
                      <td className="py-3 pr-3 text-xs tabular-nums text-muted-foreground">
                        {formatIstTimestamp(evt.createdAt)}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant={evt.source === "admin" ? "dispensed" : "neutral"}>
                          {evt.source}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-ink">{evt.actorName ?? "Unknown"}</div>
                        <div className="text-xs text-muted-foreground">
                          {evt.actorRole ?? "—"} {evt.actorStaffCode ? `· ${evt.actorStaffCode}` : ""}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-ink">{evt.action}</td>
                      <td className="py-3 pr-3 text-xs text-muted-foreground">
                        {evt.targetType}
                        {evt.targetId ? `:${evt.targetId.slice(0, 12)}` : ""}
                      </td>
                      <td className="py-3 text-xs text-muted-foreground">
                        {evt.reason ?? (Object.keys(evt.metadata).length ? JSON.stringify(evt.metadata) : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
