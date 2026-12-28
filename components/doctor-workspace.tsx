"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Pill,
  QrCode,
  Radio,
  ShieldCheck,
} from "lucide-react";
import { ActiveOrdersList } from "@/components/doctor/active-orders-list";
import { ClinicalClearancePanel } from "@/components/clinical-clearance-panel";
import { DischargeReadyPanel } from "@/components/discharge-ready-panel";
import { FloatingBedDock } from "@/components/doctor/floating-bed-dock";
import {
  createDefaultOrderDraft,
  OrderDraftForm,
  type OrderDraftState,
} from "@/components/doctor/order-draft-form";
import { InstructionBuilder } from "@/components/instruction-builder";
import { Medallion, type MedallionTone } from "@/components/medallion";
import {
  PatientDocumentsPanel,
  type PatientDocumentRow,
} from "@/components/patient-documents-panel";
import { QrBedsidePanel } from "@/components/qr-bedside-panel";
import { SectionTabs } from "@/components/section-tabs";
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  VoiceOrderDictation,
  type VoiceDraftResult,
} from "@/components/voice-order-dictation";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import {
  ROUTE_OPTIONS,
  TIME_HHMM_REGEX,
  findOrderWarnings,
  type FoodTiming,
  type OrderWarning,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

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

export interface DoctorPatient {
  id: string;
  patient_id: string;
  bed_number: string;
  full_name: string;
  age: number;
  phone: string;
  language: string;
  allergies: string[];
  admitting_diagnosis: string | null;
  uhid: string;
  clinically_cleared_at: string | null;
  discharge_ready_at: string | null;
  withdraw_reason: string | null;
}

export interface DoctorOrder {
  id: string;
  admission_id: string;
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
}

export interface DoctorStaleGuide {
  admission_id: string;
  language: string;
}

interface DoctorWorkspaceProps {
  patients: DoctorPatient[];
  orders: DoctorOrder[];
  staleGuides?: DoctorStaleGuide[];
  activeLinks?: Record<string, string>;
  documentsByAdmission?: Record<string, PatientDocumentRow[]>;
  demoMode?: boolean;
}

type FieldErrors = Partial<Record<"drugName" | "dose" | "route" | "times" | "days", string>>;

function getShortName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

function getBedTone(hasAllergy: boolean, activeOrders: DoctorOrder[]): MedallionTone {
  if (hasAllergy) return "overdue";
  if (activeOrders.some((o) => o.status === "dispensed")) return "ready";
  if (activeOrders.some((o) => o.status === "prescribed")) return "waiting";
  return "given";
}

export function DoctorWorkspace({
  patients,
  orders,
  staleGuides = [],
  activeLinks = {},
  documentsByAdmission = {},
  demoMode = false,
}: DoctorWorkspaceProps) {
  const router = useRouter();
  const realtimeStatus = useRealtimeStatus(
    [
      "medication_orders",
      "dose_events",
      "bedside_instructions",
      "admissions",
      "ward_beds",
      "patient_documents",
      "patient_document_versions",
    ],
    "doctor-ward-updates",
  );

  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? "");
  const [section, setSection] = useState<"orders" | "safety" | "clearance" | "documents">("orders");
  const [draftsByBed, setDraftsByBed] = useState<Record<string, OrderDraftState>>({});
  const [serverWarningsByBed, setServerWarningsByBed] = useState<
    Record<string, OrderWarning[] | null>
  >({});
  const [draftNoticeByBed, setDraftNoticeByBed] = useState<
    Record<string, { unclear: string[]; appliedPreset: string | null } | null>
  >({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [stopDialogOrderId, setStopDialogOrderId] = useState<string | null>(null);
  const leftHand = useSyncExternalStore(
    subscribeHandPreference,
    getHandSnapshot,
    getHandServerSnapshot,
  );
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);

  const swipeCardRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    pointerId: number | null;
    startX: number;
    startY: number;
    startTime: number;
    dx: number;
    lock: "x" | "y" | null;
  }>({ pointerId: null, startX: 0, startY: 0, startTime: 0, dx: 0, lock: null });

  function toggleHandedness() {
    setHandPreference(!leftHand);
  }

  const selectedIndex = useMemo(() => {
    const idx = patients.findIndex((p) => p.id === selectedPatientId);
    return idx >= 0 ? idx : 0;
  }, [patients, selectedPatientId]);

  const selectedPatient = patients[selectedIndex] ?? null;

  const currentDraft = useMemo(() => {
    if (!selectedPatient) return createDefaultOrderDraft();
    return draftsByBed[selectedPatient.id] ?? createDefaultOrderDraft();
  }, [draftsByBed, selectedPatient]);

  const patientOrders = useMemo(
    () => orders.filter((o) => o.admission_id === selectedPatient?.id),
    [orders, selectedPatient],
  );

  const activeOrders = useMemo(
    () => patientOrders.filter((o) => o.status === "prescribed" || o.status === "dispensed"),
    [patientOrders],
  );

  const selectedStaleLanguages = useMemo(() => {
    if (!selectedPatient) return [];
    const languages = staleGuides
      .filter((guide) => guide.admission_id === selectedPatient.id)
      .map((guide) => guide.language);
    return Array.from(new Set(languages));
  }, [selectedPatient, staleGuides]);

  const liveWarnings = useMemo(() => {
    if (!selectedPatient) return [];
    return findOrderWarnings(
      currentDraft.drugName,
      selectedPatient.allergies,
      activeOrders.map((o) => o.drug_name),
    );
  }, [activeOrders, currentDraft.drugName, selectedPatient]);

  const visibleWarnings =
    (selectedPatient ? serverWarningsByBed[selectedPatient.id] : null) ?? liveWarnings;

  const dockBeds = useMemo(
    () =>
      patients.map((p) => ({
        id: p.id,
        bedNumber: p.bed_number,
        shortName: getShortName(p.full_name),
        hasAllergy: (p.allergies?.length ?? 0) > 0,
        activeOrderCount: orders.filter(
          (o) => o.admission_id === p.id && (o.status === "prescribed" || o.status === "dispensed"),
        ).length,
      })),
    [orders, patients],
  );

  function selectPatient(patientId: string) {
    if (patientId === selectedPatientId) return;
    setSelectedPatientId(patientId);
    setFieldErrors({});
    setFormError(null);
    setFormSuccess(null);
  }

  function updateDraft(patch: Partial<OrderDraftState>) {
    if (!selectedPatient) return;
    const pid = selectedPatient.id;
    setDraftsByBed((prev) => ({
      ...prev,
      [pid]: { ...(prev[pid] ?? createDefaultOrderDraft()), ...patch },
    }));
    if ("drugName" in patch) {
      setServerWarningsByBed((prev) => ({ ...prev, [pid]: null }));
    }
    setFieldErrors({});
    setFormError(null);
  }

  function applyVoiceDraft({ draft, appliedPreset }: VoiceDraftResult) {
    if (!selectedPatient) return;
    const pid = selectedPatient.id;
    const matchedRoute = draft.route
      ? ROUTE_OPTIONS.find((opt) => opt.toLowerCase() === draft.route?.toLowerCase())
      : undefined;

    setDraftsByBed((prev) => {
      const existing = prev[pid] ?? createDefaultOrderDraft();
      return {
        ...prev,
        [pid]: {
          drugName: draft.drug_name ?? "",
          dose: draft.dose ?? "",
          route: matchedRoute ?? existing.route,
          times: draft.times.length > 0 ? draft.times : existing.times,
          food: (draft.food as FoodTiming | null) ?? existing.food,
          days: draft.days ?? existing.days,
          acknowledged: false,
        },
      };
    });
    setServerWarningsByBed((prev) => ({ ...prev, [pid]: null }));
    setDraftNoticeByBed((prev) => ({
      ...prev,
      [pid]: { unclear: draft.unclear, appliedPreset },
    }));
    setFieldErrors({});
    setFormError(null);
    setFormSuccess(null);
  }

  function openVoiceSheet() {
    setVoiceSheetOpen(true);
  }

  async function submitOrder() {
    if (!selectedPatient || submitting || orderLockedReason) return;
    setFormError(null);
    setFormSuccess(null);

    const errors: FieldErrors = {};
    if (!currentDraft.drugName.trim()) errors.drugName = "Drug name is required.";
    if (!currentDraft.dose.trim()) errors.dose = "Dose is required.";
    if (!currentDraft.route.trim()) errors.route = "Route is required.";
    if (
      currentDraft.times.length === 0 ||
      currentDraft.times.length > 8 ||
      !currentDraft.times.every((t) => TIME_HHMM_REGEX.test(t))
    ) {
      errors.times = "Add 1 to 8 valid 24-hour HH:MM times.";
    }
    if (!Number.isInteger(currentDraft.days) || currentDraft.days < 1 || currentDraft.days > 90) {
      errors.days = "Duration must be 1 to 90 days.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Check highlighted order fields before saving.");
      document.getElementById("order-card-heading")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      return;
    }

    if (visibleWarnings.length > 0 && !currentDraft.acknowledged) {
      setServerWarningsByBed((prev) => ({ ...prev, [selectedPatient.id]: visibleWarnings }));
      const msg = "Acknowledge the simple name-match warning before saving this order.";
      setFormError(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          admissionId: selectedPatient.id,
          drugName: currentDraft.drugName.trim(),
          dose: currentDraft.dose.trim(),
          route: currentDraft.route,
          times: currentDraft.times,
          food: currentDraft.food,
          days: currentDraft.days,
          acknowledgedWarnings: currentDraft.acknowledged,
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        error?: string;
        requiresAcknowledgement?: boolean;
        warnings?: OrderWarning[];
      };

      if (response.status === 409 && payload.requiresAcknowledgement && payload.warnings) {
        setServerWarningsByBed((prev) => ({ ...prev, [selectedPatient.id]: payload.warnings! }));
        updateDraft({ acknowledged: false });
        const msg = payload.error ?? "Review warnings before confirming.";
        setFormError(msg);
        toast.error(msg);
        return;
      }

      if (!response.ok) {
        const msg = payload.error ?? "Could not save order. Check fields and try again.";
        setFormError(msg);
        toast.error(msg);
        return;
      }

      const msg = `Order saved for Bed ${selectedPatient.bed_number}: ${currentDraft.drugName.trim()} ${currentDraft.dose.trim()}.`;
      setFormSuccess(msg);
      toast.success(msg);
      setDraftsByBed((prev) => ({
        ...prev,
        [selectedPatient.id]: {
          ...createDefaultOrderDraft(),
          route: currentDraft.route,
          food: currentDraft.food,
        },
      }));
      setServerWarningsByBed((prev) => ({ ...prev, [selectedPatient.id]: null }));
      setDraftNoticeByBed((prev) => ({ ...prev, [selectedPatient.id]: null }));
      router.refresh();
    } catch {
      const msg = "Network error while saving order. Check connection and try again.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopOrder(orderId: string, label: string) {
    setFormError(null);
    setFormSuccess(null);
    setStoppingId(orderId);
    try {
      const response = await fetch(`/api/orders/${orderId}/stop`, { method: "POST" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        const msg = payload.error ?? "Could not stop order.";
        setFormError(msg);
        toast.error(msg);
        return;
      }
      setStopDialogOrderId(null);
      const msg = `Stopped ${label}. Remaining due doses cancelled.`;
      setFormSuccess(msg);
      toast.success(msg);
      router.refresh();
    } catch {
      const msg = "Network error while stopping order.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setStoppingId(null);
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLElement>) {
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

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    const card = swipeCardRef.current;
    if (!card || drag.pointerId !== e.pointerId) return;
    const mx = e.clientX - drag.startX;
    const my = e.clientY - drag.startY;
    if (!drag.lock && Math.hypot(mx, my) > 10) {
      drag.lock = Math.abs(mx) > Math.abs(my) ? "x" : "y";
    }
    if (drag.lock !== "x") return;
    card.style.transition = "none";
    const atEdge =
      (selectedIndex === 0 && mx > 0) || (selectedIndex === patients.length - 1 && mx < 0);
    drag.dx = atEdge ? mx * 0.22 : mx;
    card.style.transform = `translateX(${drag.dx}px)`;
  }

  function handlePointerEnd(e: React.PointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    const card = swipeCardRef.current;
    if (!card || drag.pointerId !== e.pointerId) return;
    if (card.hasPointerCapture(e.pointerId)) card.releasePointerCapture(e.pointerId);
    const velocity = drag.dx / Math.max(1, performance.now() - drag.startTime);
    const shouldSwitch = Math.abs(drag.dx) > card.offsetWidth * 0.24 || Math.abs(velocity) > 0.5;
    card.style.transition = "transform 260ms var(--ease-out)";
    card.style.transform = "";
    drag.pointerId = null;
    if (shouldSwitch && drag.dx < 0 && selectedIndex < patients.length - 1) {
      selectPatient(patients[selectedIndex + 1].id);
    } else if (shouldSwitch && drag.dx > 0 && selectedIndex > 0) {
      selectPatient(patients[selectedIndex - 1].id);
    }
  }

  if (patients.length === 0 || !selectedPatient) {
    return (
      <Alert className="border-border bg-primary-soft">
        <AlertTitle>No admitted beds found</AlertTitle>
        <AlertDescription>
          Run <code>npm run seed</code> to add demo admitted patients.
        </AlertDescription>
      </Alert>
    );
  }

  const hasAllergy = (selectedPatient.allergies?.length ?? 0) > 0;
  const bedTone = getBedTone(hasAllergy, activeOrders);
  const draftNotice = draftNoticeByBed[selectedPatient.id] ?? null;
  const dockLocked = visibleWarnings.length > 0 && !currentDraft.acknowledged;
  const orderLockedReason = !selectedPatient.clinically_cleared_at
    ? "Clinical clearance is required before adding medication orders."
    : selectedPatient.discharge_ready_at
      ? "This stay is discharge-ready. Order actions are locked until the doctor withdraws readiness."
      : null;
  const guideLockedReason = orderLockedReason;

  return (
    <div className="space-y-5 pb-[var(--dock-clearance)]">
      {/* Compact status & handedness toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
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
          <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
            {patients.length} admitted stays
          </span>
        </div>

        <button
          type="button"
          aria-pressed={leftHand}
          onClick={toggleHandedness}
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

      {selectedStaleLanguages.length > 0 ? (
        <Alert className="border-warn-border bg-warn-bg text-warn-ink">
          <AlertTriangle className="h-5 w-5 text-warn-ink" aria-hidden="true" />
          <AlertTitle className="font-bold text-warn-ink">
            Previous bedside guide marked stale — rebuild &amp; re-approve
          </AlertTitle>
          <AlertDescription className="text-sm text-warn-ink">
            Orders for Bed {selectedPatient.bed_number} changed after approval (
            {selectedStaleLanguages
              .map((code) => LANGUAGE_LABELS[code as SupportedLanguage] ?? code)
              .join(", ")}
            ). The family page hides stale instructions until a new draft passes the safety gate
            and is approved below.
          </AlertDescription>
        </Alert>
      ) : null}

      {/* 1. Swipeable Patient Header */}
      <section
        ref={swipeCardRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={cn(
          "paper-card cursor-grab touch-pan-y p-5 will-change-transform active:cursor-grabbing sm:p-6",
          hasAllergy && "paper-card-urgent",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 select-none">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Medallion label={selectedPatient.bed_number} tone={bedTone} />
              {hasAllergy ? (
                <Badge variant="overdue" className="py-1.5 text-xs">
                  <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Allergy: {selectedPatient.allergies.join(", ")}
                </Badge>
              ) : (
                <Badge variant="given" className="py-1.5 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  No recorded allergies
                </Badge>
              )}
              <span className="inline-flex items-center rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground tabular-nums">
                {LANGUAGE_LABELS[selectedPatient.language as SupportedLanguage] ??
                  selectedPatient.language}{" "}
                · Age {selectedPatient.age} · {selectedPatient.uhid}
              </span>
            </div>
            <h1 className="font-display text-3xl leading-[1.08] font-semibold tracking-[-0.025em] [overflow-wrap:anywhere] text-ink sm:text-4xl">
              {selectedPatient.full_name}
            </h1>
          </div>

          <span className="hidden items-center gap-1 rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted-foreground sm:inline-flex">
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Swipe header to switch bed
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
      </section>

      <SectionTabs
        ariaLabel="Doctor workspace sections"
        value={section}
        onValueChange={setSection}
        items={[
          {
            value: "orders",
            label: "Orders",
            icon: Pill,
            count: activeOrders.length,
          },
          {
            value: "safety",
            label: "Safety & QR",
            icon: QrCode,
            count: selectedStaleLanguages.length > 0 ? selectedStaleLanguages.length : undefined,
            alert: selectedStaleLanguages.length > 0,
          },
          {
            value: "clearance",
            label: "Clearance & Discharge",
            icon: ShieldCheck,
          },
          {
            value: "documents",
            label: "Documents",
            icon: FileText,
            count: (documentsByAdmission[selectedPatient.id] ?? []).length,
          },
        ]}
      />

      {section === "orders" ? (
        <div className="space-y-5">
          <section className={cn("paper-card p-5 sm:p-6", hasAllergy && "paper-card-urgent")}>
            <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2
                  id="order-card-heading"
                  className="font-display text-xl font-semibold tracking-[-0.02em] text-ink sm:text-2xl"
                >
                  Medication order details
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Speak by voice or tap presets below. Every time uses 24-hour IST.
                </p>
              </div>
            </div>

            <div className="mb-4">
              <VoiceOrderDictation
                key={selectedPatient.id}
                admissionId={selectedPatient.id}
                bedNumber={selectedPatient.bed_number}
                patientName={selectedPatient.full_name}
                open={voiceSheetOpen}
                onOpenChange={setVoiceSheetOpen}
                onDraftReady={applyVoiceDraft}
                disabled={Boolean(orderLockedReason)}
              />
            </div>

            {draftNotice ? (
              <Alert className="mb-4 border-warn-border bg-warn-bg text-warn-ink">
                <AlertTriangle className="h-5 w-5 text-warn-ink" aria-hidden="true" />
                <AlertTitle className="font-bold text-warn-ink">
                  Draft — confirm before saving
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-sm text-warn-ink">
                  <p>
                    Review every extracted field below before saving.
                    {draftNotice.appliedPreset
                      ? ` Default ${draftNotice.appliedPreset} clock times were filled from the code table — confirm they match your intent.`
                      : ""}
                  </p>
                  {draftNotice.unclear.length > 0 ? (
                    <ul className="list-disc pl-5">
                      {draftNotice.unclear.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}

            <OrderDraftForm
              bedNumber={selectedPatient.bed_number}
              patientName={selectedPatient.full_name}
              draft={currentDraft}
              warnings={visibleWarnings}
              fieldErrors={fieldErrors}
              formError={formError}
              formSuccess={formSuccess}
              submitting={submitting}
              lockedReason={orderLockedReason}
              onChange={updateDraft}
              onSubmit={() => void submitOrder()}
            />
          </section>

          <ActiveOrdersList
            bedNumber={selectedPatient.bed_number}
            orders={patientOrders}
            activeCount={activeOrders.length}
            stoppingId={stoppingId}
            stopDialogOrderId={stopDialogOrderId}
            onStopDialogChange={setStopDialogOrderId}
            onConfirmStop={(id, label) => void handleStopOrder(id, label)}
          />
        </div>
      ) : null}

      {section === "clearance" ? (
        <div className="space-y-5">
          <ClinicalClearancePanel
            key={`clearance-${selectedPatient.id}`}
            admissionId={selectedPatient.id}
            bedNumber={selectedPatient.bed_number}
            patientName={selectedPatient.full_name}
            allergies={selectedPatient.allergies}
            admittingDiagnosis={selectedPatient.admitting_diagnosis}
            clinicallyClearedAt={selectedPatient.clinically_cleared_at}
            activeDrugNames={activeOrders.map((order) => order.drug_name)}
          />

          <DischargeReadyPanel
            key={`ready-${selectedPatient.id}`}
            admissionId={selectedPatient.id}
            bedNumber={selectedPatient.bed_number}
            clinicallyClearedAt={selectedPatient.clinically_cleared_at}
            dischargeReadyAt={selectedPatient.discharge_ready_at}
            activeOrderCount={activeOrders.length}
            withdrawReason={selectedPatient.withdraw_reason}
          />
        </div>
      ) : null}

      {section === "safety" ? (
        <div className="space-y-5">
          <InstructionBuilder
            key={`builder-${selectedPatient.id}`}
            admissionId={selectedPatient.id}
            bedNumber={selectedPatient.bed_number}
            preferredLanguage={selectedPatient.language}
            activeOrderCount={activeOrders.length}
            demoMode={demoMode}
            lockedReason={guideLockedReason}
          />

          <div id="bottom-qr-card">
            <QrBedsidePanel
              key={`qr-${selectedPatient.id}`}
              admissionId={selectedPatient.id}
              bedNumber={selectedPatient.bed_number}
              initialExpiresAt={activeLinks[selectedPatient.id] ?? null}
              lockedReason={guideLockedReason}
            />
          </div>
        </div>
      ) : null}

      {section === "documents" ? (
        <PatientDocumentsPanel
          key={`docs-${selectedPatient.id}`}
          documents={documentsByAdmission[selectedPatient.id] ?? []}
          bedNumber={selectedPatient.bed_number}
        />
      ) : null}

      {/* Floating Bottom Bed Dock */}
      <FloatingBedDock
        beds={dockBeds}
        activeBedId={selectedPatient.id}
        leftHand={leftHand}
        primaryLabel={
          orderLockedReason
            ? "Order entry locked"
            : dockLocked
              ? "Acknowledge warning"
              : `Save bed ${selectedPatient.bed_number}`
        }
        primaryDisabled={dockLocked || Boolean(orderLockedReason)}
        submitting={submitting}
        onSelectBed={selectPatient}
        onPrevBed={() =>
          selectPatient(patients[(selectedIndex - 1 + patients.length) % patients.length].id)
        }
        onNextBed={() => selectPatient(patients[(selectedIndex + 1) % patients.length].id)}
        onSpeak={openVoiceSheet}
        onPrimaryAction={() => void submitOrder()}
      />
    </div>
  );
}
