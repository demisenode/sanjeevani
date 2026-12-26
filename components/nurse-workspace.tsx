"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  PauseCircle,
  Pill,
  Radio,
  WifiOff,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import {
  NurseClinicalNotes,
  type NurseClinicalNote,
} from "@/components/nurse-clinical-notes";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import {
  formatDateTimeIST,
  formatFoodTiming,
  formatTimeIST,
  isDoseOverdue,
  type RecordDoseStatus,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

export interface NursePatient {
  id: string;
  bed_number: string;
  full_name: string;
  allergies: string[];
  language: string;
}

export interface NurseDose {
  id: string;
  order_id: string;
  patient_id: string;
  drug_name: string;
  dose: string;
  route: string;
  food: string;
  order_status: string;
  due_at: string;
  status: string;
  reason: string | null;
  recorded_at: string | null;
}

interface NurseWorkspaceProps {
  patients: NursePatient[];
  doses: NurseDose[];
  clinicalNotesByPatient: Record<string, NurseClinicalNote[]>;
}

const NURSE_REALTIME_TABLES = [
  "medication_orders",
  "dose_events",
  "questions",
  "clinical_notes",
  "bedside_instructions",
] as const;

let currentNowMs = Date.now();
let tickInterval: ReturnType<typeof setInterval> | null = null;
const tickListeners = new Set<() => void>();

function subscribeNowTick(listener: () => void) {
  tickListeners.add(listener);
  if (!tickInterval) {
    currentNowMs = Date.now();
    tickInterval = setInterval(() => {
      currentNowMs = Date.now();
      for (const cb of tickListeners) cb();
    }, 30_000);
  }
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0 && tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  };
}

function getNowSnapshot() {
  return currentNowMs;
}

function getNowServerSnapshot() {
  return 0;
}

/** Shared 30s clock isolated from NurseWorkspace so NurseClinicalNotes never re-renders on tick. */
function useNowTick(): number {
  return useSyncExternalStore(subscribeNowTick, getNowSnapshot, getNowServerSnapshot);
}

function TotalOverdueBadge({ doses }: { doses: NurseDose[] }) {
  const nowMs = useNowTick();
  const totalOverdue = useMemo(
    () => (nowMs === 0 ? 0 : doses.filter((d) => isDoseOverdue(d.status, d.due_at, nowMs)).length),
    [doses, nowMs],
  );

  if (totalOverdue > 0) {
    return (
      <Badge variant="overdue" className="gap-1.5 px-3 py-1.5">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        {totalOverdue} overdue (&gt;30 min)
      </Badge>
    );
  }
  return (
    <Badge variant="given" className="gap-1.5 px-3 py-1.5">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      No overdue doses
    </Badge>
  );
}

function WardBedButton({
  patient,
  patientDoses,
  isSelected,
  onSelect,
}: {
  patient: NursePatient;
  patientDoses: NurseDose[];
  isSelected: boolean;
  onSelect: () => void;
}) {
  const nowMs = useNowTick();
  const dueCount = patientDoses.filter((d) => d.status === "due").length;
  const overdueCount =
    nowMs === 0 ? 0 : patientDoses.filter((d) => isDoseOverdue(d.status, d.due_at, nowMs)).length;
  const hasAllergy = (patient.allergies?.length ?? 0) > 0;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "pressable flex min-h-[124px] flex-col justify-between rounded-[14px] border p-4 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
        isSelected
          ? "border-primary bg-primary-soft"
          : overdueCount > 0
            ? "border-danger-border bg-danger-bg/40 hover:bg-danger-bg/60"
            : "border-border bg-white hover:bg-muted-surface",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-2xl leading-none font-bold text-ink tabular-nums">
          {patient.bed_number}
        </span>
        {overdueCount > 0 ? (
          <Badge variant="overdue" className="shrink-0 gap-1 px-2 py-0.5 tabular-nums">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            {overdueCount} late
          </Badge>
        ) : dueCount > 0 ? (
          <Badge variant="prescribed" className="shrink-0 gap-1 px-2 py-0.5 tabular-nums">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {dueCount} due
          </Badge>
        ) : (
          <Badge variant="given" className="shrink-0 gap-1 px-2 py-0.5">
            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            Clear
          </Badge>
        )}
      </div>
      <div className="mt-2 min-w-0">
        <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink">{patient.full_name}</p>
        <p className="text-xs text-muted-foreground">
          {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
        </p>
      </div>
      {hasAllergy ? (
        <Badge variant="overdue" className="mt-2 w-fit max-w-full gap-1 px-2 py-0.5">
          <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
          {patient.allergies.join(", ")}
        </Badge>
      ) : null}
    </button>
  );
}

function DueDoseItem({
  dose,
  confirmedIdentity,
  submitting,
  reasonOpen,
  pendingStatus,
  reasonDraft,
  onMarkGiven,
  onOpenReason,
  onReasonChange,
  onConfirmReason,
  onCancelReason,
}: {
  dose: NurseDose;
  confirmedIdentity: boolean;
  submitting: boolean;
  reasonOpen: boolean;
  pendingStatus: "held" | "missed";
  reasonDraft: string;
  onMarkGiven: () => void;
  onOpenReason: (status: "held" | "missed") => void;
  onReasonChange: (value: string) => void;
  onConfirmReason: () => void;
  onCancelReason: () => void;
}) {
  const nowMs = useNowTick();
  const overdue = nowMs === 0 ? false : isDoseOverdue(dose.status, dose.due_at, nowMs);
  const isDispensed = dose.order_status === "dispensed";

  return (
    <li
      className={cn(
        "space-y-3 rounded-[14px] border bg-white p-4",
        overdue ? "border-danger-border" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-bold [overflow-wrap:anywhere] text-ink tabular-nums">
              {formatTimeIST(dose.due_at)} IST — {dose.drug_name} {dose.dose}
            </span>
            {overdue ? (
              <Badge variant="overdue" className="gap-1">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Overdue
              </Badge>
            ) : isDispensed ? (
              <Badge variant="dispensed" className="gap-1">
                <Pill className="h-3 w-3" aria-hidden="true" />
                Ready
              </Badge>
            ) : (
              <Badge variant="prescribed" className="gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                Waiting for dispensary
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatDateTimeIST(dose.due_at)} IST · {dose.route} · {formatFoodTiming(dose.food)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="h-[52px] px-4"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={onMarkGiven}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Saving..." : "Mark given"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-[52px] border-warn-border px-4 text-warn-ink hover:bg-warn-bg"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={() => onOpenReason("held")}
          >
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            Held
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-[52px] border-danger-border px-4 text-danger-ink hover:bg-danger-bg"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={() => onOpenReason("missed")}
          >
            <Ban className="h-4 w-4" aria-hidden="true" />
            Missed
          </Button>
        </div>
      </div>

      {reasonOpen ? (
        <div className="enter-rise flex flex-col gap-2 rounded-[10px] bg-primary-soft/50 p-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1">
            <Label htmlFor={`reason-${dose.id}`} className="text-xs font-semibold text-ink">
              Reason required for marking {pendingStatus}
            </Label>
            <Input
              id={`reason-${dose.id}`}
              placeholder="e.g. Patient vomiting / fasting for scan"
              className="h-12 border-border bg-white text-base"
              value={reasonDraft}
              onChange={(e) => onReasonChange(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="destructive"
            className="h-[52px] px-5"
            disabled={submitting}
            onClick={onConfirmReason}
          >
            Confirm {pendingStatus}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-[52px] border-border"
            onClick={onCancelReason}
          >
            Cancel
          </Button>
        </div>
      ) : null}
    </li>
  );
}

export function NurseWorkspace({
  patients,
  doses,
  clinicalNotesByPatient,
}: NurseWorkspaceProps) {
  const router = useRouter();
  const realtimeStatus = useRealtimeStatus(NURSE_REALTIME_TABLES, "nurse-ward-updates");

  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? "");
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [openReasonDoseId, setOpenReasonDoseId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<"held" | "missed">("held");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId],
  );

  const selectedPatientSummary = useMemo(
    () =>
      selectedPatient
        ? {
            id: selectedPatient.id,
            bed_number: selectedPatient.bed_number,
            full_name: selectedPatient.full_name,
          }
        : null,
    [selectedPatient],
  );

  const dosesByPatient = useMemo(() => {
    const map = new Map<string, NurseDose[]>();
    for (const dose of doses) {
      const list = map.get(dose.patient_id) ?? [];
      list.push(dose);
      map.set(dose.patient_id, list);
    }
    return map;
  }, [doses]);

  const selectedDoses = useMemo(
    () => dosesByPatient.get(selectedPatient?.id ?? "") ?? [],
    [dosesByPatient, selectedPatient],
  );

  const upcomingDoses = selectedDoses.filter((d) => d.status === "due");
  const recordedDoses = selectedDoses
    .filter((d) => d.status !== "due" && d.status !== "cancelled")
    .slice(0, 10);

  function selectPatient(patientId: string) {
    setSelectedPatientId(patientId);
    setConfirmedIdentity(false);
    setOpenReasonDoseId(null);
    setError(null);
    setSuccess(null);
  }

  async function recordDose(dose: NurseDose, status: RecordDoseStatus, reason?: string) {
    if (!confirmedIdentity || !selectedPatient) {
      setError("Confirm the patient bed number and full name first.");
      return;
    }
    const cleanReason = reason?.trim() ?? "";
    if (status !== "given" && !cleanReason) {
      setError("Enter a reason when marking a dose held or missed.");
      return;
    }

    setError(null);
    setSuccess(null);
    setSubmittingId(dose.id);
    try {
      const response = await fetch(`/api/doses/${dose.id}/record`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          reason: status === "given" ? undefined : cleanReason,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Could not record dose.");
        return;
      }

      setOpenReasonDoseId(null);
      setReasonDrafts((prev) => {
        const next = { ...prev };
        delete next[dose.id];
        return next;
      });
      setSuccess(
        `Recorded ${dose.drug_name} ${dose.dose} as ${status} for Bed ${selectedPatient.bed_number}.`,
      );
      router.refresh();
    } catch {
      setError("Network error while recording dose.");
    } finally {
      setSubmittingId(null);
    }
  }

  if (patients.length === 0) {
    return (
      <Alert className="border-border bg-primary-soft">
        <AlertTitle>No admitted beds found</AlertTitle>
        <AlertDescription>
          Run <code>npm run seed</code> to add demo beds.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Nurse station</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Confirm bed and patient name before recording each dispensed dose.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TotalOverdueBadge doses={doses} />
          {realtimeStatus === "connected" ? (
            <Badge variant="given" className="gap-1.5 px-3 py-1.5">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Live sync on
            </Badge>
          ) : realtimeStatus === "error" ? (
            <Badge variant="overdue" className="gap-1.5 px-3 py-1.5" role="status">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Sync disconnected — refresh page
            </Badge>
          ) : (
            <Badge variant="neutral" className="gap-1.5 px-3 py-1.5">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Connecting sync...
            </Badge>
          )}
        </div>
      </div>

      <section aria-label="Ward grid" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-5">
        {patients.map((patient) => (
          <WardBedButton
            key={patient.id}
            patient={patient}
            patientDoses={dosesByPatient.get(patient.id) ?? []}
            isSelected={patient.id === selectedPatient?.id}
            onSelect={() => selectPatient(patient.id)}
          />
        ))}
      </section>

      {selectedPatient && selectedPatientSummary ? (
        <>
          <Card className="border-border">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-xl [overflow-wrap:anywhere] text-ink">
                    Bed {selectedPatient.bed_number} - {selectedPatient.full_name}
                  </CardTitle>
                  <CardDescription className="text-muted-foreground">
                    Overdue is computed for due doses more than 30 minutes past scheduled time (IST).
                  </CardDescription>
                </div>
                {selectedPatient.allergies.length > 0 ? (
                  <Badge variant="overdue" className="max-w-full shrink-0 gap-1.5 px-3 py-1.5 text-sm">
                    <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Allergy: {selectedPatient.allergies.join(", ")}
                  </Badge>
                ) : null}
              </div>

              <label className="mt-4 flex min-h-[52px] cursor-pointer items-start gap-3 rounded-[10px] border border-primary/40 bg-primary-soft px-4 py-3 text-sm font-semibold text-ink">
                <Checkbox
                  className="mt-0.5"
                  checked={confirmedIdentity}
                  onCheckedChange={(checked) => setConfirmedIdentity(checked === true)}
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  I confirmed Bed {selectedPatient.bed_number} and patient name{" "}
                  <strong>{selectedPatient.full_name}</strong>.
                </span>
              </label>
            </CardHeader>

            <CardContent className="space-y-6">
              {error ? (
                <Alert className="border-danger-border bg-danger-bg text-danger-ink">
                  <AlertDescription className="font-medium text-danger-ink">{error}</AlertDescription>
                </Alert>
              ) : null}

              {success ? (
                <Alert className="border-success-border bg-success-surface text-success-ink">
                  <CheckCircle2 className="h-4 w-4 text-success-ink" aria-hidden="true" />
                  <AlertDescription className="font-medium text-success-ink">
                    {success}
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="space-y-3">
                <h2 className="text-base font-bold text-ink tabular-nums">
                  Due doses ({upcomingDoses.length})
                </h2>
                {upcomingDoses.length > 0 ? (
                  <ul className="space-y-3">
                    {upcomingDoses.map((dose) => (
                      <DueDoseItem
                        key={dose.id}
                        dose={dose}
                        confirmedIdentity={confirmedIdentity}
                        submitting={submittingId === dose.id}
                        reasonOpen={openReasonDoseId === dose.id}
                        pendingStatus={pendingStatus}
                        reasonDraft={reasonDrafts[dose.id] ?? ""}
                        onMarkGiven={() => void recordDose(dose, "given")}
                        onOpenReason={(status) => {
                          setPendingStatus(status);
                          setOpenReasonDoseId(dose.id);
                        }}
                        onReasonChange={(value) =>
                          setReasonDrafts((prev) => ({
                            ...prev,
                            [dose.id]: value,
                          }))
                        }
                        onConfirmReason={() =>
                          void recordDose(dose, pendingStatus, reasonDrafts[dose.id])
                        }
                        onCancelReason={() => setOpenReasonDoseId(null)}
                      />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No due doses for this bed.</p>
                )}
              </div>

              {recordedDoses.length > 0 ? (
                <div className="space-y-2.5 border-t border-border pt-4">
                  <h2 className="text-base font-bold text-ink">Recent recorded doses</h2>
                  <ul className="space-y-2">
                    {recordedDoses.map((dose) => (
                      <li
                        key={dose.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-[14px] border border-border bg-white px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold [overflow-wrap:anywhere] text-ink tabular-nums">
                            {dose.drug_name} {dose.dose} - scheduled {formatDateTimeIST(dose.due_at)} IST
                          </p>
                          <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                            {dose.recorded_at ? `Recorded ${formatDateTimeIST(dose.recorded_at)} IST` : ""}
                            {dose.reason ? ` · Reason: ${dose.reason}` : ""}
                          </p>
                        </div>
                        <Badge
                          variant={
                            dose.status === "given"
                              ? "given"
                              : dose.status === "held"
                                ? "prescribed"
                                : "overdue"
                          }
                          className="capitalize"
                        >
                          {dose.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <NurseClinicalNotes
            key={`notes-${selectedPatientSummary.id}`}
            patient={selectedPatientSummary}
            notes={clinicalNotesByPatient[selectedPatientSummary.id] ?? null}
          />
        </>
      ) : null}
    </div>
  );
}
