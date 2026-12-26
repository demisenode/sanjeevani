"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Pill,
  Radio,
  Search,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import { formatDateTimeIST, formatFoodTiming } from "@/lib/orders";

export interface DispensaryOrder {
  id: string;
  drug_name: string;
  dose: string;
  route: string;
  times: string[];
  food: string;
  days: number;
  status: string;
  collected_by_name: string | null;
  dispensed_at: string | null;
  created_at: string;
  bed_number: string;
  uhid: string;
  allergies: string[];
}

interface DispensaryWorkspaceProps {
  orders: DispensaryOrder[];
}

export function DispensaryWorkspace({ orders }: DispensaryWorkspaceProps) {
  const router = useRouter();
  const realtimeStatus = useRealtimeStatus(
    ["medication_orders"],
    "dispensary-queue-updates",
  );

  const [query, setQuery] = useState("");
  const [collectors, setCollectors] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesQuery = (order: DispensaryOrder) => {
    if (!normalizedQuery) return true;
    return (
      order.bed_number.toLowerCase().includes(normalizedQuery) ||
      order.uhid.toLowerCase().includes(normalizedQuery) ||
      order.drug_name.toLowerCase().includes(normalizedQuery)
    );
  };

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === "prescribed" && matchesQuery(o)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, normalizedQuery],
  );

  const dispensedOrders = useMemo(
    () => orders.filter((o) => o.status === "dispensed" && matchesQuery(o)).slice(0, 12),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, normalizedQuery],
  );

  async function handleDispense(order: DispensaryOrder, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const collectorName = (collectors[order.id] ?? "").trim();
    if (!collectorName) {
      const msg = `Enter collector name before handing over ${order.drug_name} for Bed ${order.bed_number}.`;
      setError(msg);
      toast.error(msg);
      return;
    }

    setError(null);
    setSuccess(null);
    setSubmittingId(order.id);
    try {
      const response = await fetch(`/api/orders/${order.id}/dispense`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectorName }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        const msg = payload.error ?? "Could not mark order dispensed.";
        setError(msg);
        toast.error(msg);
        return;
      }

      setCollectors((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      const msg = `Dispensed ${order.drug_name} ${order.dose} for Bed ${order.bed_number} (collected by ${collectorName}).`;
      setSuccess(msg);
      toast.success(msg);
      router.refresh();
    } catch {
      const msg = "Network error while marking order dispensed.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Dispensary counter</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search by bed or UHID, verify collector name, and hand over prescribed medicines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="prescribed" className="gap-1.5 px-3 py-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {orders.filter((o) => o.status === "prescribed").length} waiting
          </Badge>
          <Badge
            variant={
              realtimeStatus === "connected"
                ? "given"
                : realtimeStatus === "error"
                  ? "overdue"
                  : "neutral"
            }
            className="gap-1.5 px-3 py-1.5"
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            {realtimeStatus === "connected"
              ? "Live sync on"
              : realtimeStatus === "error"
                ? "Sync disconnected — refresh page"
                : "Connecting sync..."}
          </Badge>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bed number (e.g. 102) or UHID..."
          className="h-12 border-border bg-white pl-11 text-base text-ink"
          aria-label="Search pending orders by bed number or UHID"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>

      {error ? (
        <Alert className="border-danger-border bg-danger-bg text-danger-ink">
          <AlertDescription className="font-medium text-danger-ink">{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert className="border-success-border bg-success-surface text-success-ink">
          <CheckCircle2 className="h-4 w-4 text-success-ink" aria-hidden="true" />
          <AlertDescription className="font-medium text-success-ink">{success}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-lg">Pending prescriptions</CardTitle>
          <CardDescription>
            Collector name is required before marking an order dispensed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pendingOrders.length > 0 ? (
            <ul className="space-y-4">
              {pendingOrders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-col gap-4 rounded-[14px] border border-border bg-white p-4 lg:flex-row lg:items-center"
                >
                  <div className="flex min-h-20 w-24 max-w-full shrink-0 flex-col items-center justify-center rounded-[12px] bg-warn-bg px-2 text-center text-warn-ink">
                    <span className="text-2xl leading-none font-bold tabular-nums [overflow-wrap:anywhere]">
                      {order.bed_number}
                    </span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Waiting
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-lg font-bold [overflow-wrap:anywhere] text-ink">
                      {order.drug_name} {order.dose}
                    </p>
                    <p className="text-sm font-semibold text-ink tabular-nums">
                      Hand over {order.days * order.times.length}{" "}
                      {order.days * order.times.length === 1 ? "dose" : "doses"}
                    </p>
                    <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                      {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                      {order.days} {order.days === 1 ? "day" : "days"} · UHID {order.uhid}
                    </p>
                    {order.allergies.length > 0 ? (
                      <div className="pt-1">
                        <Badge variant="overdue" className="gap-1">
                          <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                          Allergy: {order.allergies.join(", ")}
                        </Badge>
                      </div>
                    ) : null}
                  </div>

                  <form
                    onSubmit={(e) => void handleDispense(order, e)}
                    className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:items-end"
                  >
                    <div className="flex-1 space-y-1 lg:w-52">
                      <Label htmlFor={`collector-${order.id}`} className="text-xs font-semibold">
                        Collector name
                      </Label>
                      <Input
                        id={`collector-${order.id}`}
                        placeholder="e.g. Ward boy Ravi"
                        className="h-12 border-border text-base"
                        autoComplete="off"
                        enterKeyHint="done"
                        value={collectors[order.id] ?? ""}
                        onChange={(e) =>
                          setCollectors((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      type="submit"
                      className="h-[52px] px-5"
                      disabled={submittingId === order.id}
                    >
                      <Pill className="h-4 w-4" aria-hidden="true" />
                      {submittingId === order.id ? "Saving..." : "Mark dispensed"}
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <Alert className="border-border bg-primary-soft">
              <AlertTitle>
                {normalizedQuery ? "No matching pending orders" : "No pending prescriptions"}
              </AlertTitle>
              <AlertDescription>
                {normalizedQuery
                  ? "No prescribed orders match that bed or UHID search."
                  : "All prescribed orders have been dispensed."}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card className="border-border">
        <CardHeader>
          <CardTitle className="text-lg">Recently dispensed</CardTitle>
          <CardDescription>Handed over to ward staff for bedside administration.</CardDescription>
        </CardHeader>
        <CardContent>
          {dispensedOrders.length > 0 ? (
            <ul className="space-y-2.5">
              {dispensedOrders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-white px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                      Bed {order.bed_number} - {order.drug_name} {order.dose}
                    </p>
                    <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                      UHID {order.uhid} · Collected by {order.collected_by_name ?? "-"}
                      {order.dispensed_at ? ` · ${formatDateTimeIST(order.dispensed_at)} IST` : ""}
                    </p>
                  </div>
                  <Badge variant="dispensed" className="shrink-0 gap-1">
                    <Pill className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Dispensed
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No dispensed orders recorded yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
