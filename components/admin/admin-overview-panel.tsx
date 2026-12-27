"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, AlertCircle, BedDouble, FileCheck2, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import { readJsonSafe, type AdminAnalyticsPayload } from "@/lib/admin";

function BarRow({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-ink">{value}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-canvas">
        <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function AdminOverviewPanel() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<AdminAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/analytics?days=${days}`, { cache: "no-store", signal });
      const body = await readJsonSafe<{ analytics?: AdminAnalyticsPayload; error?: string }>(res);
      if (signal?.aborted) return;
      if (!res.ok || !body?.analytics) {
        setData(null);
        setError(body?.error ?? `Could not load analytics (HTTP ${res.status}).`);
        return;
      }
      setData(body.analytics);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setData(null);
      setError("Network error while loading analytics.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    const controller = new AbortController();
    const id = window.setTimeout(() => {
      void loadAnalytics(controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [loadAnalytics]);

  const localeEntries = Object.entries(data?.safety_multilingual.approved_guides_by_locale ?? {});
  const maxLocaleCount = Math.max(1, ...localeEntries.map(([, c]) => c));
  const orderEntries = Object.entries(data?.medication_loop.orders_by_status ?? {});
  const maxOrderCount = Math.max(1, ...orderEntries.map(([, c]) => c));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">System overview</h1>
          <p className="text-sm text-muted-foreground">
            Aggregate hospital metrics only — zero patient PII exposed to admin.
          </p>
        </div>
        <select
          aria-label="Analytics window"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="min-h-[44px] rounded-[10px] border border-input bg-surface px-3 text-sm font-medium"
        >
          <option value={1}>Last 24 hours</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {loading || !data ? (
        <p className="text-sm text-muted-foreground">Loading aggregate metrics...</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <BedDouble className="h-4 w-4 text-brand" aria-hidden="true" />
                  Bed occupancy
                </CardDescription>
                <CardTitle className="text-3xl tabular-nums text-ink">
                  {data.operations.occupancy_pct}%
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                {data.operations.occupied_beds} / {data.operations.active_beds} active · {data.operations.maintenance_beds} maint
              </CardContent>
            </Card>

            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <Activity className="h-4 w-4 text-brand" aria-hidden="true" />
                  Overdue doses (&gt;30m)
                </CardDescription>
                <CardTitle className="text-3xl tabular-nums text-ink">
                  {data.medication_loop.overdue_doses_gt30m}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                Avg dispense {data.medication_loop.avg_dispense_turnaround_min} min · Held {data.medication_loop.held_rate_pct}%
              </CardContent>
            </Card>

            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
                  Safety-gate pass rate
                </CardDescription>
                <CardTitle className="text-3xl tabular-nums text-ink">
                  {data.safety_multilingual.safety_pass_rate_pct}%
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                {data.safety_multilingual.active_bedside_links} active QR · {data.safety_multilingual.questions_urgent_open} urgent open
              </CardContent>
            </Card>

            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader className="pb-2">
                <CardDescription className="flex items-center gap-1.5">
                  <FileCheck2 className="h-4 w-4 text-brand" aria-hidden="true" />
                  Docs pending review
                </CardDescription>
                <CardTitle className="text-3xl tabular-nums text-ink">
                  {data.reception_documents.docs_pending_verification}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground tabular-nums">
                Verified {data.reception_documents.docs_verified_window} · Rejected {data.reception_documents.docs_rejected_window}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader>
                <CardTitle className="text-lg text-ink">Medication orders by status</CardTitle>
                <CardDescription className="tabular-nums">
                  Admissions {data.operations.admissions_window} · Discharges {data.operations.discharges_window} · Avg LOS {data.operations.avg_length_of_stay_hours}h
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {orderEntries.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No orders yet.</p>
                ) : (
                  orderEntries.map(([status, count]) => (
                    <BarRow key={status} label={status} value={count} max={maxOrderCount} />
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="rounded-[14px] border-border-soft bg-surface">
              <CardHeader>
                <CardTitle className="text-lg text-ink">Approved guides by locale</CardTitle>
                <CardDescription className="tabular-nums">
                  Passed {data.safety_multilingual.guides_passed_count} · Blocked {data.safety_multilingual.guides_blocked_count}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {localeEntries.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No approved guides yet.</p>
                ) : (
                  localeEntries.map(([loc, count]) => (
                    <BarRow
                      key={loc}
                      label={LANGUAGE_LABELS[loc as SupportedLanguage] ?? loc}
                      value={count}
                      max={maxLocaleCount}
                    />
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="rounded-[14px] border-border-soft bg-surface">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg text-ink">Sarvam AI telemetry</CardTitle>
                <CardDescription className="tabular-nums">
                  {data.sarvam_ai.tracked
                    ? `${data.sarvam_ai.total_calls ?? 0} calls · ${data.sarvam_ai.error_rate_pct ?? 0}% error rate · Avg ${data.sarvam_ai.avg_latency_ms ?? 0} ms · ${data.sarvam_ai.cache_hits ?? 0} cache hits`
                    : data.sarvam_ai.reason ?? "Telemetry disabled."}
                </CardDescription>
              </div>
              <Badge variant={data.sarvam_ai.tracked ? "given" : "neutral"}>
                {data.sarvam_ai.tracked ? "Live" : "Disabled"}
              </Badge>
            </CardHeader>
            {data.sarvam_ai.tracked && (data.sarvam_ai.by_model?.length ?? 0) > 0 ? (
              <CardContent className="space-y-3">
                {(() => {
                  const models = data.sarvam_ai.by_model ?? [];
                  const maxCalls = Math.max(1, ...models.map((m) => m.calls));
                  return models.map((m) => (
                    <BarRow
                      key={m.model}
                      label={`${m.model} (${m.avg_latency_ms} ms avg · ${m.errors} err · ${m.cache_hits} cached)`}
                      value={m.calls}
                      max={maxCalls}
                    />
                  ));
                })()}
              </CardContent>
            ) : data.sarvam_ai.tracked ? (
              <CardContent>
                <p className="text-sm text-muted-foreground">No Sarvam AI calls recorded in this window yet.</p>
              </CardContent>
            ) : null}
          </Card>
        </>
      )}
    </div>
  );
}
