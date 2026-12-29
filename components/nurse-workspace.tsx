"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  LayoutGrid,
  MessageSquare,
  PauseCircle,
  Pill,
  Radio,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from "lucide-react";
import { ClinicalClearancePanel } from "@/components/clinical-clearance-panel";
import { NurseCoworkDrawer } from "@/components/nurse-cowork-drawer";
import {
  FloatingBedDock,
  type DockBedItem,
} from "@/components/doctor/floating-bed-dock";
import { Medallion } from "@/components/medallion";
import { PRANA_EASE_OUT } from "@/components/motion-provider";
import {
  PatientDocumentsPanel,
  type PatientDocumentRow,
} from "@/components/patient-documents-panel";
import {
  NurseClinicalNotes,
  type NurseClinicalNote,
} from "@/components/nurse-clinical-notes";
import {
  NurseQuestionsInbox,
  type InboxQuestion,
} from "@/components/nurse-questions-inbox";
import { SectionTabs } from "@/components/section-tabs";
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  patient_id: string;
  bed_number: string;
  full_name: string;
  allergies: string[];
  language: string;
  admitting_diagnosis: string | null;
  clinically_cleared_at: string | null;
  discharge_ready_at: string | null;
}

export interface NurseDose {
  id: string;
  order_id: string;
  admission_id: string;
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
  questions: InboxQuestion[];
  activeDrugNamesByAdmission?: Record<string, string[]>;
  documentsByAdmission?: Record<string, PatientDocumentRow[]>;
}

const HAND_STORAGE_KEY = "sanjeevani:dock-hand";
const handListeners = new Set<() => void>();

function subscribeHandPreference(listener: () => void) {
  handListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    handListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getHandSnapshot(): boolean {
  try {
    return window.localStorage.getItem(HAND_STORAGE_KEY) === "left";
  } catch {
    return false;
  }
}

function getHandServerSnapshot(): boolean {
  return false;
}

function setHandPreference(left: boolean) {
  try {
    window.localStorage.setItem(HAND_STORAGE_KEY, left ? "left" : "right");
  } catch {
    // Ignore storage access errors in private mode.
  }
  for (const cb of handListeners) cb();
}

const NURSE_REALTIME_TABLES = [
  "medication_orders",
  "dose_events",
  "questions",
  "clinical_notes",
  "bedside_instructions",
  "admissions",
  "ward_beds",
  "patient_documents",
  "patient_document_versions",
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
      <Badge variant="overdue" className="px-3 py-1.5 tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        {totalOverdue} overdue (&gt;30 min)
      </Badge>
    );
  }
  return (
    <Badge variant="given" className="px-3 py-1.5">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      No overdue doses
    </Badge>
  );
}

function WardBedCard({
  patient,
  patientDoses,
  openQuestionCount,
  urgentQuestionCount,
  onSelect,
}: {
  patient: NursePatient;
  patientDoses: NurseDose[];
  openQuestionCount: number;
  urgentQuestionCount: number;
  onSelect: () => void;
}) {
  const nowMs = useNowTick();
  const dueCount = patientDoses.filter((d) => d.status === "due").length;
  const overdueCount =
    nowMs === 0 ? 0 : patientDoses.filter((d) => isDoseOverdue(d.status, d.due_at, nowMs)).length;
  const hasAllergy = (patient.allergies?.length ?? 0) > 0;
  const nextDue = patientDoses.find((d) => d.status === "due") ?? null;
  const isUrgentCard = overdueCount > 0 || urgentQuestionCount > 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "pressable paper-card flex min-h-[176px] flex-col justify-between p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        isUrgentCard ? "paper-card-urgent" : "prana-hover-surface",
      )}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <span className="font-display text-4xl leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
          {patient.bed_number}
        </span>
        {overdueCount > 0 ? (
          <Badge variant="overdue" className="shrink-0 tabular-nums">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            {overdueCount} late
          </Badge>
        ) : dueCount > 0 ? (
          <Badge variant="prescribed" className="shrink-0 tabular-nums">
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            {dueCount} due
          </Badge>
        ) : (
          <Badge variant="given" className="shrink-0">
            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            Clear
          </Badge>
        )}
      </div>

      <div className="mt-3 min-w-0 space-y-0.5">
        <p className="text-base font-bold [overflow-wrap:anywhere] text-ink">{patient.full_name}</p>
        <p className="text-xs text-muted-foreground">
          {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
        </p>
      </div>

      <div className="mt-3 flex w-full flex-col gap-1.5">
        {nextDue ? (
          <p className="font-mono text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
            Next: {formatTimeIST(nextDue.due_at)} · {nextDue.drug_name}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">All caught up</p>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          {hasAllergy ? (
            <Badge variant="overdue">
              <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
              {patient.allergies.join(", ")}
            </Badge>
          ) : null}
          {openQuestionCount > 0 ? (
            <Badge variant={urgentQuestionCount > 0 ? "overdue" : "dispensed"} className="tabular-nums">
              <MessageSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
              {openQuestionCount} {openQuestionCount === 1 ? "question" : "questions"}
            </Badge>
          ) : null}
        </div>
      </div>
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
    <motion.li
      layout="position"
      initial={{ opacity: 0, transform: "translateY(6px)" }}
      animate={{ opacity: 1, transform: "translateY(0px)" }}
      exit={{ opacity: 0, transform: "scale(0.97)" }}
      transition={{ duration: 0.2, ease: PRANA_EASE_OUT }}
      className={cn(
        "space-y-3 rounded-[18px] border p-4",
        overdue ? "border-danger-border bg-danger-wash" : "border-border-soft bg-canvas",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-base font-bold [overflow-wrap:anywhere] text-ink tabular-nums">
              {formatTimeIST(dose.due_at)} IST
            </span>
            <span className="text-base font-bold [overflow-wrap:anywhere] text-ink">
              {dose.drug_name} {dose.dose}
            </span>
            {overdue ? (
              <Badge variant="overdue">
                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                Overdue
              </Badge>
            ) : isDispensed ? (
              <Badge variant="dispensed">
                <Pill className="h-3 w-3" aria-hidden="true" />
                Ready
              </Badge>
            ) : (
              <Badge variant="prescribed">
                <Clock className="h-3 w-3" aria-hidden="true" />
                At pharmacy
              </Badge>
            )}
          </div>
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {formatDateTimeIST(dose.due_at)} IST · {dose.route} · {formatFoodTiming(dose.food)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={onMarkGiven}
            className="min-h-[52px] px-5"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Saving..." : "Mark given"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={() => onOpenReason("held")}
            className="min-h-[52px] border-warn-border bg-surface px-4 text-warn-ink hover:bg-warn-bg"
          >
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            Held
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!confirmedIdentity || !isDispensed || submitting}
            onClick={() => onOpenReason("missed")}
            className="min-h-[52px] border-danger-border bg-surface px-4 text-danger-ink hover:bg-danger-bg"
          >
            <Ban className="h-4 w-4" aria-hidden="true" />
            Missed
          </Button>
        </div>
      </div>

      {reasonOpen ? (
        <div className="enter-rise flex flex-col gap-2.5 rounded-[14px] border border-border-soft bg-surface p-3.5 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label htmlFor={`reason-${dose.id}`}>
              Reason required for marking {pendingStatus}
            </Label>
            <Input
              id={`reason-${dose.id}`}
              placeholder="e.g. Patient vomiting / fasting for scan"
              value={reasonDraft}
              onChange={(e) => onReasonChange(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="destructive"
            className="min-h-[50px]"
            disabled={submitting}
            onClick={onConfirmReason}
          >
            Confirm {pendingStatus}
          </Button>
          <Button type="button" variant="outline" className="min-h-[50px]" onClick={onCancelReason}>
            Cancel
          </Button>
        </div>
      ) : null}
    </motion.li>
  );
}

export function NurseWorkspace({
  patients,
  doses,
  clinicalNotesByPatient,
  questions,
  activeDrugNamesByAdmission = {},
  documentsByAdmission = {},
}: NurseWorkspaceProps) {
  const router = useRouter();
  const realtimeStatus = useRealtimeStatus(NURSE_REALTIME_TABLES, "nurse-ward-updates");

  // null = Ward Grid overview; string = Focus view for that bed.
  const [focusedPatientId, setFocusedPatientId] = useState<string | null>(null);
  const [confirmedIdentity, setConfirmedIdentity] = useState(false);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [openReasonDoseId, setOpenReasonDoseId] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<"held" | "missed">("held");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [section, setSection] = useState<"doses" | "notes" | "questions" | "clearance">("doses");
  const [coworkOpen, setCoworkOpen] = useState(false);
  const [vitalsSheetOpen, setVitalsSheetOpen] = useState(false);
  const [inboxSheetOpen, setInboxSheetOpen] = useState(false);
  const leftHand = useSyncExternalStore(
    subscribeHandPreference,
    getHandSnapshot,
    getHandServerSnapshot,
  );

  const swipeCardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    dx: number;
    startTime: number;
    lock: "x" | "y" | null;
  }>({ pointerId: null, startX: 0, startY: 0, dx: 0, startTime: 0, lock: null });

  const nowMs = useNowTick();
  const focusedIndex = useMemo(
    () => (focusedPatientId ? patients.findIndex((p) => p.id === focusedPatientId) : -1),
    [focusedPatientId, patients],
  );
  const focusedPatient = focusedIndex >= 0 ? patients[focusedIndex] : null;

  const focusedPatientSummary = useMemo(
    () =>
      focusedPatient
        ? {
            id: focusedPatient.id,
            bed_number: focusedPatient.bed_number,
            full_name: focusedPatient.full_name,
          }
        : null,
    [focusedPatient],
  );

  const dosesByPatient = useMemo(() => {
    const map = new Map<string, NurseDose[]>();
    for (const dose of doses) {
      const list = map.get(dose.admission_id) ?? [];
      list.push(dose);
      map.set(dose.admission_id, list);
    }
    return map;
  }, [doses]);

  const questionCountsByPatient = useMemo(() => {
    const open = new Map<string, number>();
    const urgent = new Map<string, number>();
    for (const q of questions) {
      if (q.status !== "open") continue;
      open.set(q.admission_id, (open.get(q.admission_id) ?? 0) + 1);
      if (q.urgent) urgent.set(q.admission_id, (urgent.get(q.admission_id) ?? 0) + 1);
    }
    return { open, urgent };
  }, [questions]);

  const totalOpenQuestions = useMemo(
    () => questions.filter((q) => q.status === "open").length,
    [questions],
  );
  const hasUrgentQuestion = useMemo(
    () => questions.some((q) => q.status === "open" && q.urgent),
    [questions],
  );

  const dockBeds = useMemo<DockBedItem[]>(
    () =>
      patients.map((p) => {
        const patientDoses = dosesByPatient.get(p.id) ?? [];
        const dueCount = patientDoses.filter((d) => d.status === "due").length;
        const overdueCount =
          nowMs === 0
            ? 0
            : patientDoses.filter((d) => isDoseOverdue(d.status, d.due_at, nowMs)).length;
        const urgentQuestions = questionCountsByPatient.urgent.get(p.id) ?? 0;
        const hasAllergy = (p.allergies?.length ?? 0) > 0;
        const statusTone: DockBedItem["statusTone"] =
          overdueCount > 0 || urgentQuestions > 0
            ? "danger"
            : dueCount > 0
              ? "warn"
              : "success";
        const statusLabel =
          overdueCount > 0
            ? `${overdueCount} overdue`
            : urgentQuestions > 0
              ? `${urgentQuestions} urgent question`
              : dueCount > 0
                ? `${dueCount} due`
                : hasAllergy
                  ? "recorded allergy"
                  : "clear";

        return {
          id: p.id,
          bedNumber: p.bed_number,
          shortName: p.full_name.trim().split(/\s+/)[0] ?? p.full_name,
          hasAllergy,
          activeOrderCount: dueCount,
          statusTone,
          statusLabel,
        };
      }),
    [dosesByPatient, nowMs, patients, questionCountsByPatient.urgent],
  );

  const selectedDoses = useMemo(
    () => dosesByPatient.get(focusedPatient?.id ?? "") ?? [],
    [dosesByPatient, focusedPatient],
  );

  const upcomingDoses = selectedDoses.filter((d) => d.status === "due");
  const recordedDoses = selectedDoses
    .filter((d) => d.status !== "due" && d.status !== "cancelled")
    .slice(0, 10);

  function openBed(patientId: string) {
    setFocusedPatientId(patientId);
    setConfirmedIdentity(false);
    setOpenReasonDoseId(null);
    setError(null);
    setSuccess(null);
  }

  function backToWard() {
    setFocusedPatientId(null);
    setConfirmedIdentity(false);
    setOpenReasonDoseId(null);
    setError(null);
    setSuccess(null);
  }

  async function recordDose(dose: NurseDose, status: RecordDoseStatus, reason?: string) {
    if (!confirmedIdentity || !focusedPatient) {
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
        `Recorded ${dose.drug_name} ${dose.dose} as ${status} for Bed ${focusedPatient.bed_number}.`,
      );
      router.refresh();
    } catch {
      setError("Network error while recording dose.");
    } finally {
      setSubmittingId(null);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("input, button, textarea, label, a")) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      dx: 0,
      lock: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const card = swipeCardRef.current;
    if (!card || drag.pointerId !== e.pointerId || focusedIndex < 0) return;
    const mx = e.clientX - drag.startX;
    const my = e.clientY - drag.startY;
    if (!drag.lock && Math.hypot(mx, my) > 10) {
      drag.lock = Math.abs(mx) > Math.abs(my) ? "x" : "y";
    }
    if (drag.lock !== "x") return;
    card.style.transition = "none";
    const atEdge =
      (focusedIndex === 0 && mx > 0) || (focusedIndex === patients.length - 1 && mx < 0);
    drag.dx = atEdge ? mx * 0.22 : mx;
    card.style.transform = `translateX(${drag.dx}px)`;
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const card = swipeCardRef.current;
    if (!card || drag.pointerId !== e.pointerId || focusedIndex < 0) return;
    if (card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
    const v = drag.dx / Math.max(1, performance.now() - drag.startTime);
    const shouldSwitch = Math.abs(drag.dx) > card.offsetWidth * 0.24 || Math.abs(v) > 0.5;
    card.style.transition = "transform 260ms var(--ease-out)";
    card.style.transform = "";
    drag.pointerId = null;
    if (shouldSwitch && drag.dx < 0 && focusedIndex < patients.length - 1) {
      openBed(patients[focusedIndex + 1].id);
    } else if (shouldSwitch && drag.dx > 0 && focusedIndex > 0) {
      openBed(patients[focusedIndex - 1].id);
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
    <div className="space-y-5 pb-[var(--dock-clearance)]">
      {/* Top status bar */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.025em] text-ink">
            {focusedPatient ? `Bed ${focusedPatient.bed_number}` : "Nurse ward overview"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {focusedPatient
              ? "Confirm bed and patient name before recording each dispensed dose."
              : "Tap any bed to open doses, vitals, and family questions."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCoworkOpen(true)}
            className="min-h-[40px] border-primary/40 bg-primary-soft text-brand hover:bg-primary-soft/80"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Ask Cowork
          </Button>
          <TotalOverdueBadge doses={doses} />
          {realtimeStatus === "connected" ? (
            <Badge variant="given" className="px-3 py-1.5">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Live sync on
            </Badge>
          ) : realtimeStatus === "error" ? (
            <Badge variant="overdue" className="px-3 py-1.5" role="status">
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Sync disconnected — refresh page
            </Badge>
          ) : (
            <Badge variant="neutral" className="px-3 py-1.5">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              Connecting sync...
            </Badge>
          )}
          <button
            type="button"
            aria-pressed={leftHand}
            onClick={() => setHandPreference(!leftHand)}
            className={cn(
              "pressable inline-flex min-h-[40px] items-center rounded-full border px-3.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              leftHand
                ? "border-primary bg-primary-soft text-brand"
                : "prana-hover-surface border-border bg-surface text-ink",
            )}
          >
            {leftHand ? "Thumb: Left" : "Thumb: Right"}
          </button>
        </div>
      </div>

      {/* Ward Grid overview */}
      {!focusedPatient ? (
        <div className="space-y-6">
          <section
            aria-label="Ward grid"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fill,minmax(240px,1fr))]"
          >
            {patients.map((patient) => (
              <WardBedCard
                key={patient.id}
                patient={patient}
                patientDoses={dosesByPatient.get(patient.id) ?? []}
                openQuestionCount={questionCountsByPatient.open.get(patient.id) ?? 0}
                urgentQuestionCount={questionCountsByPatient.urgent.get(patient.id) ?? 0}
                onSelect={() => openBed(patient.id)}
              />
            ))}
          </section>

          <div id="nurse-questions-inbox">
            <NurseQuestionsInbox questions={questions} />
          </div>
        </div>
      ) : (
        /* Single-patient Focus View */
        <div className="space-y-5">
          {/* Mobile / portrait tablet (<=1024px) sheet triggers */}
          <div className="flex flex-wrap gap-2 lg:hidden">
            <Button
              type="button"
              variant="outline"
              onClick={() => setVitalsSheetOpen(true)}
              className="min-h-12 flex-1 bg-surface"
            >
              <Activity className="h-4 w-4" aria-hidden="true" />
              Vitals &amp; handoff
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setInboxSheetOpen(true)}
              className="min-h-12 flex-1 bg-surface"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Questions ({totalOpenQuestions})
            </Button>
          </div>

          <div id="nurse-section-tabs">
            <SectionTabs
              ariaLabel="Nurse bed sections"
            value={section}
            onValueChange={setSection}
            items={[
              {
                value: "doses",
                label: "Doses",
                icon: Pill,
                count: upcomingDoses.length,
              },
              {
                value: "notes",
                label: "Vitals & Notes",
                icon: Activity,
              },
              {
                value: "questions",
                label: "Family Questions",
                icon: MessageSquare,
                count: totalOpenQuestions,
                alert: questions.some((q) => q.status === "open" && q.urgent),
              },
              {
                value: "clearance",
                label: "Clearance & Docs",
                icon: ShieldCheck,
                count: (documentsByAdmission[focusedPatient.id] ?? []).length,
              },
            ]}
          />
          </div>

          {section === "doses" ? (
          <Card className={cn(focusedPatient.allergies.length > 0 && "paper-card-urgent")}>
            <CardHeader>
              <div
                ref={swipeCardRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerEnd}
                onPointerCancel={handlePointerEnd}
                className="cursor-grab touch-pan-y will-change-transform select-none active:cursor-grabbing"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Medallion
                        label={focusedPatient.bed_number}
                        tone={focusedPatient.allergies.length > 0 ? "overdue" : "ready"}
                      />
                      {focusedPatient.allergies.length > 0 ? (
                        <Badge variant="overdue">
                          <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Allergy: {focusedPatient.allergies.join(", ")}
                        </Badge>
                      ) : (
                        <Badge variant="given">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          No recorded allergies
                        </Badge>
                      )}
                    </div>
                    <CardTitle className="text-2xl [overflow-wrap:anywhere] text-ink sm:text-3xl">
                      {focusedPatient.full_name}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Overdue triggers 30 minutes past scheduled IST time. Swipe header to switch
                      bed.
                    </CardDescription>
                  </div>
                </div>
              </div>

              <label className="mt-4 flex min-h-[54px] cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] border-brand/30 bg-primary-soft px-4 py-3 text-sm font-semibold text-ink">
                <Checkbox
                  checked={confirmedIdentity}
                  onCheckedChange={(checked) => setConfirmedIdentity(checked === true)}
                />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  I confirmed Bed {focusedPatient.bed_number} and patient name{" "}
                  <strong>{focusedPatient.full_name}</strong>.
                </span>
              </label>
            </CardHeader>

            <CardContent className="space-y-6">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription className="font-medium">{error}</AlertDescription>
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
                <h2 className="font-display text-xl font-semibold text-ink tabular-nums">
                  Due doses ({upcomingDoses.length})
                </h2>
                {upcomingDoses.length > 0 ? (
                  <ul className="space-y-3">
                    <AnimatePresence mode="popLayout" initial={false}>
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
                    </AnimatePresence>
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No due doses for this bed.</p>
                )}
              </div>

              {recordedDoses.length > 0 ? (
                <div className="space-y-2.5 border-t border-border-soft pt-4">
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Recent recorded doses
                  </h2>
                  <ul className="space-y-2">
                    {recordedDoses.map((dose) => (
                      <li
                        key={dose.id}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-[14px] border border-border-soft bg-canvas px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold [overflow-wrap:anywhere] text-ink tabular-nums">
                            {dose.drug_name} {dose.dose} · {formatDateTimeIST(dose.due_at)} IST
                          </p>
                          <p className="font-mono text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                            {dose.recorded_at
                              ? `Recorded ${formatDateTimeIST(dose.recorded_at)} IST`
                              : ""}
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
          ) : null}

          {section === "clearance" ? (
            <div className="space-y-5">
              <ClinicalClearancePanel
                key={`clearance-${focusedPatient.id}`}
                admissionId={focusedPatient.id}
                bedNumber={focusedPatient.bed_number}
                patientName={focusedPatient.full_name}
                allergies={focusedPatient.allergies}
                admittingDiagnosis={focusedPatient.admitting_diagnosis}
                clinicallyClearedAt={focusedPatient.clinically_cleared_at}
                activeDrugNames={activeDrugNamesByAdmission[focusedPatient.id] ?? []}
              />

              <PatientDocumentsPanel
                key={`docs-${focusedPatient.id}`}
                documents={documentsByAdmission[focusedPatient.id] ?? []}
                bedNumber={focusedPatient.bed_number}
              />
            </div>
          ) : null}

          {section === "notes" && focusedPatientSummary ? (
            <NurseClinicalNotes
              key={`notes-section-${focusedPatientSummary.id}`}
              patient={focusedPatientSummary}
              notes={clinicalNotesByPatient[focusedPatientSummary.id] ?? null}
            />
          ) : null}

          {section === "questions" ? (
            <NurseQuestionsInbox questions={questions} />
          ) : null}

          {/* Narrow viewport (<=1024px) Slide-up Bottom Sheets */}
          {focusedPatientSummary ? (
            <>
              <Dialog.Root open={vitalsSheetOpen} onOpenChange={setVitalsSheetOpen}>
                <Dialog.Portal>
                  <Dialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/40" />
                  <Dialog.Content className="sheet-motion fixed bottom-0 left-1/2 z-50 max-h-[86dvh] w-[min(760px,100%)] -translate-x-1/2 overflow-y-auto rounded-t-[28px] border-t border-border bg-canvas px-4 pt-3 pb-[calc(28px+env(safe-area-inset-bottom,0px))] shadow-2xl focus-visible:outline-2 focus-visible:outline-ring">
                    <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-border" aria-hidden="true" />
                    <div className="mb-3 flex items-center justify-between px-1">
                      <Dialog.Title className="font-display text-xl font-semibold text-ink">
                        Vitals &amp; handoff · Bed {focusedPatientSummary.bed_number}
                      </Dialog.Title>
                      <Dialog.Close asChild>
                        <Button type="button" variant="outline" size="sm" className="min-h-10">
                          Close
                        </Button>
                      </Dialog.Close>
                    </div>
                    <NurseClinicalNotes
                      key={`notes-sheet-${focusedPatientSummary.id}`}
                      patient={focusedPatientSummary}
                      notes={clinicalNotesByPatient[focusedPatientSummary.id] ?? null}
                    />
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>

              <Dialog.Root open={inboxSheetOpen} onOpenChange={setInboxSheetOpen}>
                <Dialog.Portal>
                  <Dialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/40" />
                  <Dialog.Content className="sheet-motion fixed bottom-0 left-1/2 z-50 max-h-[86dvh] w-[min(760px,100%)] -translate-x-1/2 overflow-y-auto rounded-t-[28px] border-t border-border bg-canvas px-4 pt-3 pb-[calc(28px+env(safe-area-inset-bottom,0px))] shadow-2xl focus-visible:outline-2 focus-visible:outline-ring">
                    <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-border" aria-hidden="true" />
                    <div className="mb-3 flex items-center justify-between px-1">
                      <Dialog.Title className="font-display text-xl font-semibold text-ink">
                        Family questions ({totalOpenQuestions} open)
                      </Dialog.Title>
                      <Dialog.Close asChild>
                        <Button type="button" variant="outline" size="sm" className="min-h-10">
                          Close
                        </Button>
                      </Dialog.Close>
                    </div>
                    <NurseQuestionsInbox questions={questions} />
                  </Dialog.Content>
                </Dialog.Portal>
              </Dialog.Root>
            </>
          ) : null}
        </div>
      )}

      <NurseCoworkDrawer
        open={coworkOpen}
        onOpenChange={setCoworkOpen}
        onJumpToPatient={(admissionId, targetSection) => {
          openBed(admissionId);
          setSection(targetSection);
        }}
      />

      <FloatingBedDock
        beds={dockBeds}
        activeBedId={focusedPatient?.id ?? ""}
        leftHand={leftHand}
        ariaLabel="Ward overview, bed switcher, and nurse quick actions"
        layoutId="nurse-active-bed-pill"
        leadingSlot={
          <Button
            type="button"
            variant={focusedPatient ? "outline" : "default"}
            onClick={backToWard}
            aria-label="Ward overview"
            aria-current={!focusedPatient ? "true" : undefined}
            className={cn(
              "h-[46px] w-[46px] shrink-0 px-0 text-sm font-bold sm:w-auto sm:px-3.5",
              focusedPatient && "border-border bg-surface text-ink",
            )}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Ward</span>
          </Button>
        }
        actionsSlot={
          <>
            {focusedPatient ? (
              <Button
                type="button"
                variant={section === "notes" ? "default" : "outline"}
                onClick={() => {
                  setSection("notes");
                  document
                    .getElementById("nurse-section-tabs")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={cn(
                  "min-h-[50px] flex-1 px-4 text-sm font-bold md:flex-none",
                  section !== "notes" && "border-border bg-surface text-ink",
                )}
              >
                <Activity className="h-[18px] w-[18px]" aria-hidden="true" />
                <span>Vitals</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant={
                focusedPatient && section === "questions"
                  ? "default"
                  : hasUrgentQuestion
                    ? "destructive"
                    : "outline"
              }
              onClick={() => {
                if (focusedPatient) {
                  setSection("questions");
                  document
                    .getElementById("nurse-section-tabs")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                } else {
                  document
                    .getElementById("nurse-questions-inbox")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }
              }}
              className={cn(
                "min-h-[50px] flex-1 px-4 text-sm font-bold tabular-nums md:flex-none",
                !(focusedPatient && section === "questions") &&
                  !hasUrgentQuestion &&
                  "border-border bg-surface text-ink",
              )}
            >
              <MessageSquare className="h-[18px] w-[18px]" aria-hidden="true" />
              <span>Questions ({totalOpenQuestions})</span>
            </Button>
          </>
        }
        onSelectBed={openBed}
        onPrevBed={() => {
          const targetIdx =
            focusedIndex >= 0
              ? (focusedIndex - 1 + patients.length) % patients.length
              : patients.length - 1;
          openBed(patients[targetIdx].id);
        }}
        onNextBed={() => {
          const targetIdx = focusedIndex >= 0 ? (focusedIndex + 1) % patients.length : 0;
          openBed(patients[targetIdx].id);
        }}
      />
    </div>
  );
}
