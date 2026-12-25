"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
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
  const realtimeConnected = useRealtimeRefresh(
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

  async function handleDispense(order: DispensaryOrder) {
    const collectorName = (collectors[order.id] ?? "").trim();
    if (!collectorName) {
      setError(`Enter collector name before handing over ${order.drug_name} for Bed ${order.bed_number}.`);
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
        setError(payload.error ?? "Could not mark order dispensed.");
        return;
      }

      setCollectors((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });
      setSuccess(
        `Dispensed ${order.drug_name} ${order.dose} for Bed ${order.bed_number} (collected by ${collectorName}).`,
      );
      router.refresh();
    } catch {
      setError("Network error while marking order dispensed.");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Dispensary counter</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Search by bed or UHID, verify collector name, and hand over prescribed medicines.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="prescribed" className="gap-1.5 px-3 py-1.5">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {orders.filter((o) => o.status === "prescribed").length} waiting
          </Badge>
          <Badge variant={realtimeConnected ? "given" : "neutral"} className="gap-1.5 px-3 py-1.5">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            {realtimeConnected ? "Live sync on" : "Connecting sync..."}
          </Badge>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#4A6467]"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bed number (e.g. 102) or UHID..."
          className="h-12 rounded-xl border-[#DCE5E4] bg-white pl-11 text-base"
          aria-label="Search pending orders by bed number or UHID"
        />
      </div>

      {error ? (
        <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
          <AlertDescription className="font-medium text-[#991B1B]">{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert className="border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]">
          <CheckCircle2 className="h-4 w-4 text-[#166534]" aria-hidden="true" />
          <AlertDescription className="font-medium text-[#166534]">{success}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="border-[#DCE5E4]">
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
                  className="flex flex-col gap-4 rounded-xl border border-[#DCE5E4] bg-white p-4 lg:flex-row lg:items-center"
                >
                  <div className="flex h-20 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-[#FEF3C7] text-[#92400E]">
                    <span className="text-2xl font-bold leading-none">{order.bed_number}</span>
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      Waiting
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-lg font-bold text-[#102A2E]">
                      {order.drug_name} {order.dose}
                    </p>
                    <p className="text-sm font-semibold text-[#102A2E]">
                      Hand over {order.days * order.times.length} dose(s)
                    </p>
                    <p className="text-sm text-[#4A6467]">
                      {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                      {order.days} day(s) · UHID {order.uhid}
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

                  <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:items-end">
                    <div className="flex-1 space-y-1 lg:w-52">
                      <Label htmlFor={`collector-${order.id}`} className="text-xs font-semibold">
                        Collector name
                      </Label>
                      <Input
                        id={`collector-${order.id}`}
                        placeholder="e.g. Ward boy Ravi"
                        className="h-12 text-base"
                        value={collectors[order.id] ?? ""}
                        onChange={(e) =>
                          setCollectors((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      className="h-12 rounded-xl bg-[#1E40AF] px-5 text-sm font-semibold text-white hover:bg-[#1E3A8A]"
                      disabled={submittingId === order.id}
                      onClick={() => void handleDispense(order)}
                    >
                      <Pill className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      {submittingId === order.id ? "Saving..." : "Mark dispensed"}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
              <AlertTitle>No matching pending orders</AlertTitle>
              <AlertDescription>
                {normalizedQuery
                  ? "No prescribed orders match that bed or UHID search."
                  : "All prescribed orders have been dispensed."}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card className="border-[#DCE5E4]">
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
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE5E4] bg-white px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#102A2E]">
                      Bed {order.bed_number} — {order.drug_name} {order.dose}
                    </p>
                    <p className="text-xs text-[#4A6467]">
                      UHID {order.uhid} · Collected by {order.collected_by_name ?? "—"}
                      {order.dispensed_at ? ` · ${formatDateTimeIST(order.dispensed_at)} IST` : ""}
                    </p>
                  </div>
                  <Badge variant="dispensed" className="gap-1">
                    <Pill className="h-3 w-3" aria-hidden="true" />
                    Dispensed
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#4A6467]">No dispensed orders recorded yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
