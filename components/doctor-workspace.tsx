"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Pill,
  Radio,
  Square,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InstructionBuilder } from "@/components/instruction-builder";
import { QrBedsidePanel } from "@/components/qr-bedside-panel";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
import {
  VoiceOrderDictation,
  type VoiceDraftResult,
} from "@/components/voice-order-dictation";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import {
  FOOD_OPTIONS,
  FREQUENCY_PRESETS,
  ROUTE_OPTIONS,
  findOrderWarnings,
  formatDateTimeIST,
  formatFoodTiming,
  type FoodTiming,
  type OrderWarning,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

export interface DoctorPatient {
  id: string;
  bed_number: string;
  full_name: string;
  age: number;
  language: string;
  allergies: string[];
  uhid: string;
}

export interface DoctorOrder {
  id: string;
  patient_id: string;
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
  patient_id: string;
  language: string;
}

interface DoctorWorkspaceProps {
  patients: DoctorPatient[];
  orders: DoctorOrder[];
  staleGuides?: DoctorStaleGuide[];
  demoMode?: boolean;
}

export function DoctorWorkspace({
  patients,
  orders,
  staleGuides = [],
  demoMode = false,
}: DoctorWorkspaceProps) {
  const router = useRouter();
  const realtimeConnected = useRealtimeRefresh(
    ["medication_orders", "dose_events", "bedside_instructions"],
    "doctor-ward-updates",
  );

  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? "");
  const [drugName, setDrugName] = useState("");
  const [dose, setDose] = useState("");
  const [route, setRoute] = useState<string>(ROUTE_OPTIONS[0]);
  const [timesText, setTimesText] = useState("08:00, 20:00");
  const [food, setFood] = useState<FoodTiming>("after");
  const [days, setDays] = useState("5");

  const [serverWarnings, setServerWarnings] = useState<OrderWarning[] | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{
    unclear: string[];
    appliedPreset: string | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? patients[0] ?? null,
    [patients, selectedPatientId],
  );

  const patientOrders = useMemo(
    () => orders.filter((o) => o.patient_id === selectedPatient?.id),
    [orders, selectedPatient],
  );

  const activeOrders = useMemo(
    () => patientOrders.filter((o) => o.status === "prescribed" || o.status === "dispensed"),
    [patientOrders],
  );

  const selectedStaleLanguages = useMemo(() => {
    if (!selectedPatient) return [];
    const languages = staleGuides
      .filter((guide) => guide.patient_id === selectedPatient.id)
      .map((guide) => guide.language);
    return Array.from(new Set(languages));
  }, [selectedPatient, staleGuides]);

  const liveWarnings = useMemo(() => {
    if (!selectedPatient) return [];
    return findOrderWarnings(
      drugName,
      selectedPatient.allergies,
      activeOrders.map((o) => o.drug_name),
    );
  }, [activeOrders, drugName, selectedPatient]);

  const visibleWarnings = serverWarnings ?? liveWarnings;

  function selectPatient(patientId: string) {
    setSelectedPatientId(patientId);
    setServerWarnings(null);
    setAcknowledged(false);
    setDraftNotice(null);
    setError(null);
    setSuccess(null);
  }

  function applyVoiceDraft({ draft, appliedPreset }: VoiceDraftResult) {
    setError(null);
    setSuccess(null);
    setServerWarnings(null);
    setAcknowledged(false);

    if (draft.drug_name !== null) setDrugName(draft.drug_name);
    else setDrugName("");
    if (draft.dose !== null) setDose(draft.dose);
    else setDose("");
    if (draft.route !== null) {
      const matched = ROUTE_OPTIONS.find(
        (opt) => opt.toLowerCase() === draft.route?.toLowerCase(),
      );
      if (matched) setRoute(matched);
    }
    if (draft.times.length > 0) setTimesText(draft.times.join(", "));
    else setTimesText("");
    if (draft.food !== null) setFood(draft.food);
    if (draft.days !== null) setDays(String(draft.days));
    else setDays("");

    setDraftNotice({
      unclear: draft.unclear,
      appliedPreset,
    });
  }

  function applyPreset(preset: keyof typeof FREQUENCY_PRESETS) {
    setTimesText(FREQUENCY_PRESETS[preset].join(", "));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPatient) return;

    setError(null);
    setSuccess(null);

    const parsedTimes = timesText
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (visibleWarnings.length > 0 && !acknowledged) {
      setServerWarnings(visibleWarnings);
      setError("Acknowledge the simple name-match warning before saving this order.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatient.id,
          drugName,
          dose,
          route,
          times: parsedTimes,
          food,
          days: Number(days),
          acknowledgedWarnings: acknowledged,
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        error?: string;
        requiresAcknowledgement?: boolean;
        warnings?: OrderWarning[];
      };

      if (response.status === 409 && payload.requiresAcknowledgement && payload.warnings) {
        setServerWarnings(payload.warnings);
        setAcknowledged(false);
        setError(payload.error ?? "Review warnings before confirming.");
        return;
      }

      if (!response.ok) {
        setError(payload.error ?? "Could not save order. Check fields and try again.");
        return;
      }

      setSuccess(`Order saved for Bed ${selectedPatient.bed_number}: ${drugName.trim()} ${dose.trim()}.`);
      setDrugName("");
      setDose("");
      setServerWarnings(null);
      setAcknowledged(false);
      setDraftNotice(null);
      router.refresh();
    } catch {
      setError("Network error while saving order. Check connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStopOrder(orderId: string, label: string) {
    setError(null);
    setSuccess(null);
    setStoppingId(orderId);
    try {
      const response = await fetch(`/api/orders/${orderId}/stop`, { method: "POST" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(payload.error ?? "Could not stop order.");
        return;
      }
      setSuccess(`Stopped ${label}. Remaining due doses cancelled.`);
      router.refresh();
    } catch {
      setError("Network error while stopping order.");
    } finally {
      setStoppingId(null);
    }
  }

  if (patients.length === 0) {
    return (
      <Alert className="border-[#DCE5E4] bg-[#F7F9F8]">
        <AlertTitle>No admitted beds found</AlertTitle>
        <AlertDescription>
          Run <code>npm run seed</code> to add demo admitted patients.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Doctor ward view</h1>
          <p className="mt-1 text-sm text-[#4A6467]">
            Select a bed, enter medication order fields, and confirm before sending to dispensary.
          </p>
        </div>
        <Badge variant={realtimeConnected ? "given" : "neutral"} className="gap-1.5 px-3 py-1.5">
          <Radio className="h-3.5 w-3.5" aria-hidden="true" />
          {realtimeConnected ? "Live sync on" : "Connecting sync..."}
        </Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-2.5" aria-label="Admitted beds">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#4A6467]">
            Admitted beds ({patients.length})
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {patients.map((patient) => {
              const isSelected = patient.id === selectedPatient?.id;
              const activeCount = orders.filter(
                (o) =>
                  o.patient_id === patient.id &&
                  (o.status === "prescribed" || o.status === "dispensed"),
              ).length;
              const hasAllergy = (patient.allergies?.length ?? 0) > 0;
              return (
                <button
                  key={patient.id}
                  type="button"
                  onClick={() => selectPatient(patient.id)}
                  className={cn(
                    "min-h-[84px] w-full rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]",
                    isSelected
                      ? "border-[#0F6E6E] bg-[#E6F2F2]"
                      : "border-[#DCE5E4] bg-white hover:bg-[#F7F9F8]",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-lg font-bold text-[#102A2E]">
                      Bed {patient.bed_number}
                    </span>
                    <Badge variant="neutral">
                      {activeCount} active
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm font-medium text-[#102A2E]">{patient.full_name}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-[#4A6467]">
                      {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
                    </span>
                    {hasAllergy ? (
                      <Badge variant="overdue" className="gap-1 px-2 py-0.5">
                        <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                        {patient.allergies.join(", ")}
                      </Badge>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {selectedPatient ? (
          <div className="space-y-6">
            {selectedStaleLanguages.length > 0 ? (
              <Alert className="border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]">
                <AlertTriangle className="h-5 w-5 text-[#92400E]" aria-hidden="true" />
                <AlertTitle className="font-bold text-[#92400E]">
                  Previous bedside guide marked stale — rebuild &amp; re-approve
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-sm text-[#92400E]">
                  <p>
                    Orders for Bed {selectedPatient.bed_number} changed after approval (
                    {selectedStaleLanguages
                      .map(
                        (code) =>
                          LANGUAGE_LABELS[code as SupportedLanguage] ?? code,
                      )
                      .join(", ")}
                    ). The family page hides stale instructions until a new draft passes the
                    safety gate and is approved below.
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}

            <Card className="border-[#DCE5E4]">
              <CardHeader className="pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-xl">
                      Bed {selectedPatient.bed_number} — {selectedPatient.full_name}
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Age {selectedPatient.age} · {selectedPatient.uhid} · Preferred language:{" "}
                      {LANGUAGE_LABELS[selectedPatient.language as SupportedLanguage] ??
                        selectedPatient.language}
                    </CardDescription>
                  </div>
                  {(selectedPatient.allergies?.length ?? 0) > 0 ? (
                    <Badge variant="overdue" className="gap-1.5 px-3 py-1.5 text-sm">
                      <AlertOctagon className="h-4 w-4" aria-hidden="true" />
                      Allergy: {selectedPatient.allergies.join(", ")}
                    </Badge>
                  ) : (
                    <Badge variant="given" className="gap-1.5 px-3 py-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      No recorded allergy
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <VoiceOrderDictation
                  key={selectedPatient.id}
                  patientId={selectedPatient.id}
                  onDraftReady={applyVoiceDraft}
                />

                {draftNotice ? (
                  <Alert className="border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]">
                    <AlertTriangle className="h-5 w-5 text-[#92400E]" aria-hidden="true" />
                    <AlertTitle className="font-bold text-[#92400E]">
                      Draft — confirm before saving
                    </AlertTitle>
                    <AlertDescription className="mt-1 space-y-1 text-sm text-[#92400E]">
                      <p>
                        Review every extracted field below before clicking{" "}
                        <strong>Confirm &amp; save order</strong>.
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

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="drugName" className="text-sm font-semibold">
                        Drug name
                      </Label>
                      <Input
                        id="drugName"
                        required
                        className="h-12 text-base"
                        placeholder="e.g. Paracetamol"
                        value={drugName}
                        onChange={(e) => {
                          setDrugName(e.target.value);
                          setServerWarnings(null);
                          setAcknowledged(false);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="dose" className="text-sm font-semibold">
                        Dose
                      </Label>
                      <Input
                        id="dose"
                        required
                        className="h-12 text-base"
                        placeholder="e.g. 500 mg"
                        value={dose}
                        onChange={(e) => setDose(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="route" className="text-sm font-semibold">
                        Route
                      </Label>
                      <select
                        id="route"
                        value={route}
                        onChange={(e) => setRoute(e.target.value)}
                        className="flex h-12 w-full rounded-md border border-[#DCE5E4] bg-white px-3 text-base text-[#102A2E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]"
                      >
                        {ROUTE_OPTIONS.map((item) => (
                          <option key={item} value={item}>
                            {item}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="food" className="text-sm font-semibold">
                        Food timing
                      </Label>
                      <select
                        id="food"
                        value={food}
                        onChange={(e) => setFood(e.target.value as FoodTiming)}
                        className="flex h-12 w-full rounded-md border border-[#DCE5E4] bg-white px-3 text-base text-[#102A2E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F6E6E]"
                      >
                        {FOOD_OPTIONS.map((item) => (
                          <option key={item} value={item}>
                            {item === "before"
                              ? "Before food"
                              : item === "after"
                                ? "After food"
                                : "Any time"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="days" className="text-sm font-semibold">
                        Days (1–90)
                      </Label>
                      <Input
                        id="days"
                        type="number"
                        min={1}
                        max={90}
                        required
                        className="h-12 text-base"
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor="times" className="text-sm font-semibold">
                        Clock times (24-hour HH:MM, IST)
                      </Label>
                      <div className="flex gap-1.5">
                        {(Object.keys(FREQUENCY_PRESETS) as Array<keyof typeof FREQUENCY_PRESETS>).map(
                          (preset) => (
                            <Button
                              key={preset}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-9 rounded-lg border-[#DCE5E4] text-xs font-semibold text-[#102A2E] hover:bg-[#E6F2F2]"
                              onClick={() => applyPreset(preset)}
                            >
                              {preset}
                            </Button>
                          ),
                        )}
                      </div>
                    </div>
                    <Input
                      id="times"
                      required
                      className="h-12 text-base"
                      placeholder="08:00, 20:00"
                      value={timesText}
                      onChange={(e) => setTimesText(e.target.value)}
                    />
                  </div>

                  {visibleWarnings.length > 0 ? (
                    <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
                      <AlertTriangle className="h-5 w-5 text-[#991B1B]" aria-hidden="true" />
                      <AlertTitle className="font-bold text-[#991B1B]">
                        Blocking warning — simple name match (not an interaction checker)
                      </AlertTitle>
                      <AlertDescription className="mt-2 space-y-2 text-[#991B1B]">
                        <ul className="list-disc space-y-1 pl-5 text-sm">
                          {visibleWarnings.map((warning) => (
                            <li key={`${warning.kind}-${warning.label}`}>
                              <strong>{warning.label}:</strong> {warning.detail}
                            </li>
                          ))}
                        </ul>
                        <label className="mt-3 flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg border border-[#FECACA] bg-white px-3 py-2 text-sm font-semibold text-[#102A2E]">
                          <Checkbox
                            checked={acknowledged}
                            onCheckedChange={(checked) => setAcknowledged(checked === true)}
                          />
                          <span>
                            I checked the patient record and want to proceed with this order.
                          </span>
                        </label>
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {error ? (
                    <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
                      <AlertDescription className="font-medium text-[#991B1B]">
                        {error}
                      </AlertDescription>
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

                  <Button
                    type="submit"
                    size="lg"
                    className="h-12 w-full rounded-xl bg-[#0F6E6E] text-base font-semibold hover:bg-[#0B5656] sm:w-auto sm:px-8"
                    disabled={submitting}
                  >
                    {submitting
                      ? "Saving order..."
                      : visibleWarnings.length > 0
                        ? "Acknowledge & save order"
                        : "Confirm & save order"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-[#DCE5E4]">
              <CardHeader>
                <CardTitle className="text-lg">
                  Orders for Bed {selectedPatient.bed_number}
                </CardTitle>
                <CardDescription>
                  New or stopped orders mark existing bedside instructions stale automatically.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {patientOrders.length === 0 ? (
                  <p className="text-sm text-[#4A6467]">
                    No medication orders yet for this bed.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {patientOrders.map((order) => {
                      const isActive =
                        order.status === "prescribed" || order.status === "dispensed";
                      return (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE5E4] bg-white p-4"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold text-[#102A2E]">
                                {order.drug_name} {order.dose}
                              </span>
                              {order.status === "prescribed" ? (
                                <Badge variant="prescribed" className="gap-1">
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                  Prescribed
                                </Badge>
                              ) : order.status === "dispensed" ? (
                                <Badge variant="dispensed" className="gap-1">
                                  <Pill className="h-3 w-3" aria-hidden="true" />
                                  Dispensed
                                </Badge>
                              ) : (
                                <Badge variant="overdue" className="gap-1">
                                  <Square className="h-3 w-3" aria-hidden="true" />
                                  Stopped
                                </Badge>
                              )}
                            </div>
                            <p className="text-sm text-[#4A6467]">
                              {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                              {order.days} day(s)
                            </p>
                            <p className="text-xs text-[#4A6467]">
                              Created {formatDateTimeIST(order.created_at)} IST
                              {order.collected_by_name
                                ? ` · Collected by ${order.collected_by_name}`
                                : ""}
                            </p>
                          </div>
                          {isActive ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-12 rounded-xl border-[#FECACA] px-4 font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
                              disabled={stoppingId === order.id}
                              onClick={() =>
                                handleStopOrder(order.id, `${order.drug_name} ${order.dose}`)
                              }
                            >
                              {stoppingId === order.id ? "Stopping..." : "Stop order"}
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>

            <InstructionBuilder
              key={`builder-${selectedPatient.id}`}
              patientId={selectedPatient.id}
              bedNumber={selectedPatient.bed_number}
              preferredLanguage={selectedPatient.language}
              activeOrderCount={activeOrders.length}
              demoMode={demoMode}
            />

            <QrBedsidePanel
              key={`qr-${selectedPatient.id}`}
              patientId={selectedPatient.id}
              bedNumber={selectedPatient.bed_number}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
