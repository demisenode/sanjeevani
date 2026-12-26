"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canMarkDischargeReady } from "@/lib/reception";

interface DischargeReadyPanelProps {
  admissionId: string;
  bedNumber: string;
  clinicallyClearedAt: string | null;
  dischargeReadyAt: string | null;
  activeOrderCount: number;
  withdrawReason: string | null;
}

export function DischargeReadyPanel({
  admissionId,
  bedNumber,
  clinicallyClearedAt,
  dischargeReadyAt,
  activeOrderCount,
  withdrawReason,
}: DischargeReadyPanelProps) {
  const router = useRouter();
  const [readyAt, setReadyAt] = useState(dischargeReadyAt);
  const [withdrawInput, setWithdrawInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const gate = canMarkDischargeReady({
    status: "admitted",
    clinicallyCleared: Boolean(clinicallyClearedAt),
    activeOrderCount,
  });

  async function markReady() {
    setError(null);
    setSubmitting(true);
    try {
      const response = await fetch(`/api/admissions/${admissionId}/discharge-ready`, {
        method: "POST",
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not mark discharge-ready.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setReadyAt(new Date().toISOString());
      toast.success(`Bed ${bedNumber} marked discharge-ready for reception.`);
      router.refresh();
    } catch {
      const msg = "Network error while marking discharge-ready.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function withdrawReady() {
    setError(null);
    const reason = withdrawInput.trim();
    if (!reason) {
      const msg = "Enter a reason to withdraw discharge readiness.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(`/api/admissions/${admissionId}/withdraw-ready`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not withdraw readiness.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setReadyAt(null);
      setWithdrawInput("");
      toast.success(`Discharge readiness withdrawn for Bed ${bedNumber}.`);
      router.refresh();
    } catch {
      const msg = "Network error while withdrawing readiness.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Discharge readiness · Bed {bedNumber}</CardTitle>
            <CardDescription className="mt-1">
              Doctor marks ready only after clinical clearance and zero active medication orders.
              Reception executes discharge from the reception desk.
            </CardDescription>
          </div>
          {readyAt ? (
            <Badge variant="given" className="px-3 py-1">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Discharge-ready
            </Badge>
          ) : (
            <Badge variant="neutral" className="px-3 py-1">
              Not ready
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        {readyAt ? (
          <div className="space-y-3">
            <Alert className="border-success-border bg-success-surface text-success-ink">
              <AlertDescription className="text-sm font-medium text-success-ink">
                Bed {bedNumber} is locked for orders, guides, QR, transfers, dispensing and doses
                until reception discharges or you withdraw readiness.
              </AlertDescription>
            </Alert>
            <div className="space-y-1.5">
              <Label htmlFor={`withdraw-ready-${admissionId}`}>Reason to withdraw readiness</Label>
              <Input
                id={`withdraw-ready-${admissionId}`}
                value={withdrawInput}
                onChange={(event) => setWithdrawInput(event.target.value)}
                placeholder="e.g. New fever, need another course"
                disabled={submitting}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => void withdrawReady()}
              className="min-h-[48px]"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              )}
              Withdraw discharge readiness
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-sm text-muted-foreground">
              {gate.allowed ? (
                <p>All discharge gates passed. Mark ready so reception can execute discharge.</p>
              ) : (
                <p>{gate.reason}</p>
              )}
              {withdrawReason ? (
                <p className="text-xs">Last withdrawn reason: {withdrawReason}</p>
              ) : null}
            </div>
            <Button type="button" disabled={!gate.allowed || submitting} onClick={() => void markReady()}>
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              Mark discharge-ready
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
