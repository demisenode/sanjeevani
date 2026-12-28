"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import {
  AlertOctagon,
  Ban,
  CheckCircle2,
  Clock,
  Pill,
  Radio,
  Search,
} from "lucide-react";
import { Medallion } from "@/components/medallion";
import { PRANA_EASE_OUT } from "@/components/motion-provider";
import { SectionTabs } from "@/components/section-tabs";
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTimeIST, formatFoodTiming } from "@/lib/orders";
import { cn } from "@/lib/utils";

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
  const [section, setSection] = useState<"pending" | "dispensed" | "stopped">("pending");
  const [collectors, setCollectors] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesQuery = useMemo(() => {
    return (order: DispensaryOrder) => {
      if (!normalizedQuery) return true;
      return (
        order.bed_number.toLowerCase().includes(normalizedQuery) ||
        order.uhid.toLowerCase().includes(normalizedQuery) ||
        order.drug_name.toLowerCase().includes(normalizedQuery)
      );
    };
  }, [normalizedQuery]);

  const pendingOrders = useMemo(
    () => orders.filter((o) => o.status === "prescribed" && matchesQuery(o)),
    [orders, matchesQuery],
  );

  const dispensedOrders = useMemo(
    () => orders.filter((o) => o.status === "dispensed" && matchesQuery(o)).slice(0, 24),
    [orders, matchesQuery],
  );

  const stoppedOrders = useMemo(
    () => orders.filter((o) => o.status === "stopped" && matchesQuery(o)).slice(0, 24),
    [orders, matchesQuery],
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
    <div className="space-y-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.025em] text-ink">
            Dispensary counter
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search by bed or UHID, verify collector name, and hand over prescribed medicines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="prescribed" className="px-3 py-1.5 font-mono tabular-nums">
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
            className="px-3 py-1.5"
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
          className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search bed number (e.g. 102) or UHID..."
          className="min-h-[52px] rounded-full pl-11"
          aria-label="Search pending orders by bed number or UHID"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="font-medium">{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert className="border-success-border bg-success-surface text-success-ink">
          <CheckCircle2 className="h-4 w-4 text-success-ink" aria-hidden="true" />
          <AlertDescription className="font-medium text-success-ink">{success}</AlertDescription>
        </Alert>
      ) : null}

      <SectionTabs
        ariaLabel="Dispensary sections"
        value={section}
        onValueChange={setSection}
        items={[
          {
            value: "pending",
            label: "Pending",
            icon: Clock,
            count: pendingOrders.length,
            alert: pendingOrders.some((o) => o.allergies.length > 0),
          },
          {
            value: "dispensed",
            label: "Dispensed",
            icon: Pill,
            count: dispensedOrders.length,
          },
          {
            value: "stopped",
            label: "Stopped",
            icon: Ban,
            count: stoppedOrders.length,
          },
        ]}
      />

      {section === "pending" ? (
      <Card>
        <CardHeader>
          <CardTitle>Pending prescriptions</CardTitle>
          <CardDescription>
            Collector name is required before handing over an order.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pendingOrders.length > 0 ? (
            <ul className="space-y-3">
              <AnimatePresence mode="popLayout" initial={false}>
                {pendingOrders.map((order) => {
                  const hasAllergy = order.allergies.length > 0;
                  const totalDoses = order.days * order.times.length;
                  return (
                    <motion.li
                      key={order.id}
                      layout="position"
                      initial={{ opacity: 0, transform: "translateY(6px)" }}
                      animate={{ opacity: 1, transform: "translateY(0px)" }}
                      exit={{ opacity: 0, transform: "scale(0.97)" }}
                      transition={{ duration: 0.2, ease: PRANA_EASE_OUT }}
                      className={cn(
                        "flex flex-col gap-4 rounded-[18px] border p-4 lg:flex-row lg:items-center",
                        hasAllergy
                          ? "border-danger-border bg-danger-wash"
                          : "border-border-soft bg-canvas",
                      )}
                    >
                      <div className="flex shrink-0 items-center gap-3 lg:flex-col lg:items-start lg:gap-1.5">
                        <Medallion
                          label={order.bed_number}
                          tone={hasAllergy ? "overdue" : "waiting"}
                          className="h-12 min-w-[68px] text-xl"
                        />
                        <Badge variant="prescribed">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          Waiting
                        </Badge>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="font-display text-xl font-semibold [overflow-wrap:anywhere] text-ink">
                          {order.drug_name} {order.dose}
                        </p>
                        <p className="text-sm font-bold text-brand tabular-nums">
                          Hand over {totalDoses} {totalDoses === 1 ? "dose" : "doses"}
                        </p>
                        <p className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                          {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                          {order.days} {order.days === 1 ? "day" : "days"} · UHID {order.uhid}
                        </p>
                        {hasAllergy ? (
                          <div className="pt-1">
                            <Badge variant="overdue">
                              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                              Allergy: {order.allergies.join(", ")}
                            </Badge>
                          </div>
                        ) : null}
                      </div>

                      <form
                        onSubmit={(e) => void handleDispense(order, e)}
                        className="flex w-full flex-col gap-2 sm:flex-row sm:items-end lg:w-auto"
                      >
                        <div className="flex-1 space-y-1.5 lg:w-52">
                          <Label htmlFor={`collector-${order.id}`}>Collector name</Label>
                          <Input
                            id={`collector-${order.id}`}
                            placeholder="e.g. Ward boy Ravi"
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
                          size="lg"
                          disabled={submittingId === order.id}
                          className="shrink-0"
                        >
                          <Pill className="h-4 w-4" aria-hidden="true" />
                          {submittingId === order.id ? "Saving..." : "Mark dispensed"}
                        </Button>
                      </form>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ) : (
            <Alert className="border-border-soft bg-primary-soft">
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
      ) : null}

      {section === "dispensed" ? (
      <Card>
        <CardHeader>
          <CardTitle>Recently dispensed</CardTitle>
          <CardDescription>Handed over to ward staff for bedside administration.</CardDescription>
        </CardHeader>
        <CardContent>
          {dispensedOrders.length > 0 ? (
            <ul className="space-y-2.5">
              {dispensedOrders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border-soft bg-canvas px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Medallion label={order.bed_number} tone="ready" className="h-10 min-w-[50px] text-sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                        {order.drug_name} {order.dose}
                      </p>
                      <p className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                        UHID {order.uhid} · Collected by {order.collected_by_name ?? "-"}
                        {order.dispensed_at ? ` · ${formatDateTimeIST(order.dispensed_at)} IST` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge variant="dispensed" className="shrink-0">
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
      ) : null}

      {section === "stopped" ? (
      <Card>
        <CardHeader>
          <CardTitle>Stopped orders</CardTitle>
          <CardDescription>Orders stopped by a doctor — do not dispense.</CardDescription>
        </CardHeader>
        <CardContent>
          {stoppedOrders.length > 0 ? (
            <ul className="space-y-2.5">
              {stoppedOrders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border-soft bg-canvas px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Medallion label={order.bed_number} tone="overdue" className="h-10 min-w-[50px] text-sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">
                        {order.drug_name} {order.dose}
                      </p>
                      <p className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                        UHID {order.uhid} · {order.route} · {formatFoodTiming(order.food)}
                      </p>
                    </div>
                  </div>
                  <Badge variant="overdue" className="shrink-0">
                    <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Stopped
                  </Badge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No stopped orders.</p>
          )}
        </CardContent>
      </Card>
      ) : null}
    </div>
  );
}
