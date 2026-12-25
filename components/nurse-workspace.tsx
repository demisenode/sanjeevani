"use client";

import { useEffect, useMemo, useState } from "react";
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
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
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

export function NurseWorkspace({
  patients,
  doses,
  clinicalNotesByPatient,
}: NurseWorkspaceProps) {
  const router = useRouter();
  const realtimeConnected = useRealtimeRefresh(
    ["medication_orders", "dose_events", "clinical_notes"],
    "nurse-ward-updates",
  );

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? "");
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [openReasonDoseId, setOpenReasonDoseId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<"held" | "missed">("held");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId],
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

  const totalOverdue = useMemo(
    () => doses.filter((d) => isDoseOverdue(d.status, d.due_at, nowMs)).length,
    [doses, nowMs],
  );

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
      <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
        <AlertTitle>No admitted beds found</AlertTitle>
        <AlertDescription>Run <code>npm run seed</code> to add demo beds.</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Nurse station</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Confirm bed and patient name before recording each dispensed dose.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {totalOverdue > 0 ? (
            <Badge variant="overdue" className="gap-1.5 px-3 py-1.5">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {totalOverdue} overdue (&gt;30 min)
            </Badge>
          ) : (
            <Badge variant="given" className="gap-1.5 px-3 py-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              No overdue doses
            </Badge>
          )}
          <Badge variant={realtimeConnected ? "given" : "neutral"} className="gap-1.5 px-3 py-1.5">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            {realtimeConnected ? "Live sync on" : "Connecting sync..."}
          </Badge>
        </div>
      </div>

      <section aria-label="Ward grid" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {patients.map((patient) => {
          const patientDoses = dosesByPatient.get(patient.id) ?? [];
          const dueCount = patientDoses.filter((d) => d.status === "due").length;
          const overdueCount = patientDoses.filter((d) =>
            isDoseOverdue(d.status, d.due_at, nowMs),
          ).length;
          const hasAllergy = (patient.allergies?.length ?? 0) > 0;
          const isSelected = patient.id === selectedPatient?.id;

          return (
            <button
              key={patient.id}
              type="button"
              onClick={() => selectPatient(patient.id)}
              className={cn(
                "flex min-h-[124px] flex-col justify-between rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]",
                isSelected
                  ? "border-[#0F6E6E] bg-[#E6F2F2]"
                  : overdueCount > 0
                    ? "border-[#FECACA] bg-[#FEE2E2]/40 hover:bg-[#FEE2E2]/60"
                    : "border-[#DCE5E4] bg-white hover:bg-[#F7F9F8]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-2xl font-bold leading-none text-[#102A2E]">
                  {patient.bed_number}
                </span>
                {overdueCount > 0 ? (
                  <Badge variant="overdue" className="gap-1 px-2 py-0.5">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {overdueCount} late
                  </Badge>
                ) : dueCount > 0 ? (
                  <Badge variant="prescribed" className="gap-1 px-2 py-0.5">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {dueCount} due
                  </Badge>
                ) : (
                  <Badge variant="given" className="gap-1 px-2 py-0.5">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Clear
                  </Badge>
                )}
              </div>
              <div className="mt-2">
                <p className="text-sm font-bold text-[#102A2E]">{patient.full_name}</p>
                <p className="text-xs text-[#4A6467]">
                  {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
                </p>
              </div>
              {hasAllergy ? (
                <Badge variant="overdue" className="mt-2 w-fit gap-1 px-2 py-0.5">
                  <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                  {patient.allergies.join(", ")}
                </Badge>
              ) : null}
            </button>
          );
        })}
      </section>

      {selectedPatient ? (
        <>
          <Card className="border-[#DCE5E4]">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-xl">
                  Bed {selectedPatient.bed_number} — {selectedPatient.full_name}
                </CardTitle>
                <CardDescription>
                  Overdue is computed for due doses more than 30 minutes past scheduled time (IST).
                </CardDescription>
              </div>
              {selectedPatient.allergies.length > 0 ? (
                <Badge variant="overdue" className="gap-1.5 px-3 py-1.5 text-sm">
                  <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                  Allergy: {selectedPatient.allergies.join(", ")}
                </Badge>
              ) : null}
            </div>

            <label className="mt-4 flex min-h-[52px] cursor-pointer items-center gap-3 rounded-xl border border-[#0F6E6E]/40 bg-[#E6F2F2] px-4 py-3 text-sm font-semibold text-[#102A2E]">
              <Checkbox
                checked={confirmedIdentity}
                onCheckedChange={(checked) => setConfirmedIdentity(checked === true)}
              />
              <span>
                I confirmed Bed {selectedPatient.bed_number} and patient name{" "}
                <strong>{selectedPatient.full_name}</strong>.
              </span>
            </label>
          </CardHeader>

          <CardContent className="space-y-6">
            {error ? (
              <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
                <AlertDescription className="font-medium text-[#991B1B]">{error}</AlertDescription>
              </Alert>
            ) : null}

            {success ? (
              <Alert className="border-[#BBF7D0] bg-[#DCFCE7] text-[#166534]">
                <CheckCircle2 className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                <AlertDescription className="font-medium text-[#166534]">
                  {success}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-3">
              <h2 className="text-base font-bold text-[#102A2E]">
                Due doses ({upcomingDoses.length})
              </h2>
              {upcomingDoses.length > 0 ? (
                <ul className="space-y-3">
                  {upcomingDoses.map((dose) => {
                    const overdue = isDoseOverdue(dose.status, dose.due_at, nowMs);
                    const isDispensed = dose.order_status === "dispensed";
                    const reasonOpen = openReasonDoseId === dose.id;

                    return (
                      <li
                        key={dose.id}
                        className={cn(
                          "space-y-3 rounded-xl border bg-white p-4",
                          overdue ? "border-[#FECACA]" : "border-[#DCE5E4]",
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold text-[#102A2E]">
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
                            <p className="text-xs text-[#4A6467]">
                              {formatDateTimeIST(dose.due_at)} IST · {dose.route} ·{" "}
                              {formatFoodTiming(dose.food)}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              className="h-12 rounded-xl bg-[#0F6E6E] px-4 font-semibold hover:bg-[#0B5656]"
                              disabled={!confirmedIdentity || !isDispensed || submittingId === dose.id}
                              onClick={() => void recordDose(dose, "given")}
                            >
                              <CheckCircle2 className="mr-1.5 h-4 w-4" aria-hidden="true" />
                              {submittingId === dose.id ? "Saving..." : "Mark given"}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-12 rounded-xl border-[#FDE68A] px-4 font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                              disabled={!confirmedIdentity || !isDispensed || submittingId === dose.id}
                              onClick={() => {
                                setPendingStatus("held");
                                setOpenReasonDoseId(dose.id);
                              }}
                            >
                              <PauseCircle className="mr-1.5 h-4 w-4" aria-hidden="true" />
                              Held
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-12 rounded-xl border-[#FECACA] px-4 font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                              disabled={!confirmedIdentity || !isDispensed || submittingId === dose.id}
                              onClick={() => {
                                setPendingStatus("missed");
                                setOpenReasonDoseId(dose.id);
                              }}
                            >
                              <Ban className="mr-1.5 h-4 w-4" aria-hidden="true" />
                              Missed
                            </Button>
                          </div>
                        </div>

                        {reasonOpen ? (
                          <div className="flex flex-col gap-2 rounded-lg bg-[#F7F9F8] p-3 sm:flex-row sm:items-end">
                            <div className="flex-1 space-y-1">
                              <Label htmlFor={`reason-${dose.id}`} className="text-xs font-semibold">
                                Reason required for marking {pendingStatus}
                              </Label>
                              <Input
                                id={`reason-${dose.id}`}
                                placeholder="e.g. Patient vomiting / fasting for scan"
                                className="h-12 bg-white text-base"
                                value={reasonDrafts[dose.id] ?? ""}
                                onChange={(e) =>
                                  setReasonDrafts((prev) => ({
                                    ...prev,
                                    [dose.id]: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <Button
                              type="button"
                              className="h-12 rounded-xl bg-[#991B1B] px-5 font-semibold text-white hover:bg-[#7F1D1D]"
                              disabled={submittingId === dose.id}
                              onClick={() =>
                                void recordDose(dose, pendingStatus, reasonDrafts[dose.id])
                              }
                            >
                              Confirm {pendingStatus}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-12 rounded-xl border-[#DCE5E4]"
                              onClick={() => setOpenReasonDoseId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-[#4A6467]">No due doses for this bed.</p>
              )}
            </div>

            {recordedDoses.length > 0 ? (
              <div className="space-y-2.5 border-t border-[#DCE5E4] pt-4">
                <h2 className="text-base font-bold text-[#102A2E]">Recent recorded doses</h2>
                <ul className="space-y-2">
                  {recordedDoses.map((dose) => (
                    <li
                      key={dose.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE5E4] bg-white px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#102A2E]">
                          {dose.drug_name} {dose.dose} — scheduled {formatDateTimeIST(dose.due_at)} IST
                        </p>
                        <p className="text-xs text-[#4A6467]">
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
            key={`notes-${selectedPatient.id}`}
            patient={{
              id: selectedPatient.id,
              bed_number: selectedPatient.bed_number,
              full_name: selectedPatient.full_name,
            }}
            notes={clinicalNotesByPatient[selectedPatient.id] ?? null}
          />
        </>
      ) : null}
    </div>
  );
}
