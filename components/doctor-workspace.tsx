"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertDialog, Select } from "radix-ui";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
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
import { useRealtimeStatus } from "@/components/use-realtime-refresh";
import {
  VoiceOrderDictation,
  type VoiceDraftResult,
} from "@/components/voice-order-dictation";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/constants";
import {
  FOOD_OPTIONS,
  FREQUENCY_PRESETS,
  ROUTE_OPTIONS,
  TIME_HHMM_REGEX,
  findOrderWarnings,
  formatDateTimeIST,
  formatFoodTiming,
  type FoodTiming,
  type OrderWarning,
} from "@/lib/orders";
import { cn } from "@/lib/utils";

const orderFormSchema = z.object({
  drugName: z.string().trim().min(1, "Drug name is required.").max(120),
  dose: z.string().trim().min(1, "Dose is required.").max(80),
  route: z.string().trim().min(1, "Route is required.").max(40),
  food: z.enum(FOOD_OPTIONS),
  days: z
    .string()
    .trim()
    .refine(
      (value) => {
        if (!/^\d+$/.test(value)) return false;
        const parsed = Number(value);
        return Number.isInteger(parsed) && parsed >= 1 && parsed <= 90;
      },
      { message: "Enter whole days from 1 to 90." },
    ),
  timesText: z
    .string()
    .trim()
    .refine(
      (value) => {
        const parts = value
          .split(/[,\s]+/)
          .map((t) => t.trim())
          .filter(Boolean);
        return (
          parts.length >= 1 &&
          parts.length <= 8 &&
          parts.every((t) => TIME_HHMM_REGEX.test(t))
        );
      },
      { message: "Use 1 to 8 times in 24-hour HH:MM format (e.g. 08:00, 20:00)." },
    ),
});

type OrderFormValues = z.infer<typeof orderFormSchema>;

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
  const realtimeStatus = useRealtimeStatus(
    ["medication_orders", "dose_events", "bedside_instructions"],
    "doctor-ward-updates",
  );

  const [selectedPatientId, setSelectedPatientId] = useState<string>(patients[0]?.id ?? "");
  const [serverWarnings, setServerWarnings] = useState<OrderWarning[] | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [draftNotice, setDraftNotice] = useState<{
    unclear: string[];
    appliedPreset: string | null;
  } | null>(null);
  const [stoppingId, setStoppingId] = useState<string | null>(null);
  const [stopDialogOrderId, setStopDialogOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const form = useForm<OrderFormValues>({
    resolver: zodResolver(orderFormSchema),
    defaultValues: {
      drugName: "",
      dose: "",
      route: ROUTE_OPTIONS[0],
      food: "after",
      days: "5",
      timesText: "08:00, 20:00",
    },
  });

  const drugNameValue = useWatch({ control: form.control, name: "drugName" }) ?? "";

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
      drugNameValue,
      selectedPatient.allergies,
      activeOrders.map((o) => o.drug_name),
    );
  }, [activeOrders, drugNameValue, selectedPatient]);

  const visibleWarnings = serverWarnings ?? liveWarnings;

  function selectPatient(patientId: string) {
    setSelectedPatientId(patientId);
    setServerWarnings(null);
    setAcknowledged(false);
    setDraftNotice(null);
    setError(null);
    setSuccess(null);
    form.clearErrors();
  }

  function applyVoiceDraft({ draft, appliedPreset }: VoiceDraftResult) {
    setError(null);
    setSuccess(null);
    setServerWarnings(null);
    setAcknowledged(false);
    form.clearErrors();

    form.setValue("drugName", draft.drug_name ?? "", { shouldValidate: false });
    form.setValue("dose", draft.dose ?? "", { shouldValidate: false });
    if (draft.route !== null) {
      const matched = ROUTE_OPTIONS.find(
        (opt) => opt.toLowerCase() === draft.route?.toLowerCase(),
      );
      if (matched) form.setValue("route", matched, { shouldValidate: false });
    }
    form.setValue("timesText", draft.times.length > 0 ? draft.times.join(", ") : "", {
      shouldValidate: false,
    });
    if (draft.food !== null) {
      form.setValue("food", draft.food as FoodTiming, { shouldValidate: false });
    }
    form.setValue("days", draft.days !== null ? String(draft.days) : "", {
      shouldValidate: false,
    });

    setDraftNotice({
      unclear: draft.unclear,
      appliedPreset,
    });
  }

  function applyPreset(preset: keyof typeof FREQUENCY_PRESETS) {
    form.setValue("timesText", FREQUENCY_PRESETS[preset].join(", "), { shouldValidate: true });
  }

  async function onSubmit(values: OrderFormValues) {
    if (!selectedPatient) return;

    setError(null);
    setSuccess(null);

    const parsedTimes = values.timesText
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    if (visibleWarnings.length > 0 && !acknowledged) {
      setServerWarnings(visibleWarnings);
      const msg = "Acknowledge the simple name-match warning before saving this order.";
      setError(msg);
      toast.error(msg);
      return;
    }

    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatient.id,
          drugName: values.drugName,
          dose: values.dose,
          route: values.route,
          times: parsedTimes,
          food: values.food,
          days: Number(values.days),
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
        const msg = payload.error ?? "Review warnings before confirming.";
        setError(msg);
        toast.error(msg);
        return;
      }

      if (!response.ok) {
        const msg = payload.error ?? "Could not save order. Check fields and try again.";
        setError(msg);
        toast.error(msg);
        return;
      }

      const msg = `Order saved for Bed ${selectedPatient.bed_number}: ${values.drugName.trim()} ${values.dose.trim()}.`;
      setSuccess(msg);
      toast.success(msg);
      form.setValue("drugName", "");
      form.setValue("dose", "");
      setServerWarnings(null);
      setAcknowledged(false);
      setDraftNotice(null);
      router.refresh();
    } catch {
      const msg = "Network error while saving order. Check connection and try again.";
      setError(msg);
      toast.error(msg);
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
        const msg = payload.error ?? "Could not stop order.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setStopDialogOrderId(null);
      const msg = `Stopped ${label}. Remaining due doses cancelled.`;
      setSuccess(msg);
      toast.success(msg);
      router.refresh();
    } catch {
      const msg = "Network error while stopping order.";
      setError(msg);
      toast.error(msg);
    } finally {
      setStoppingId(null);
    }
  }

  if (patients.length === 0) {
    return (
      <Alert className="border-border bg-primary-soft">
        <AlertTitle>No admitted beds found</AlertTitle>
        <AlertDescription>
          Run <code>npm run seed</code> to add demo admitted patients.
        </AlertDescription>
      </Alert>
    );
  }

  const drugNameField = form.register("drugName");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Doctor ward view</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a bed, enter medication order fields, and confirm before sending to dispensary.
          </p>
        </div>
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

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-2.5" aria-label="Admitted beds">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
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
                  aria-pressed={isSelected}
                  onClick={() => selectPatient(patient.id)}
                  className={cn(
                    "pressable min-h-[84px] w-full rounded-[14px] border p-3.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none",
                    isSelected
                      ? "border-primary bg-primary-soft"
                      : "border-border bg-white hover:bg-primary-soft/50",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-lg font-bold [overflow-wrap:anywhere] text-ink">
                      Bed {patient.bed_number}
                    </span>
                    <Badge variant="neutral" className="shrink-0 tabular-nums">
                      {activeCount} active
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere] text-ink">
                    {patient.full_name}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      {LANGUAGE_LABELS[patient.language as SupportedLanguage] ?? patient.language}
                    </span>
                    {hasAllergy ? (
                      <Badge variant="overdue" className="shrink-0 gap-1 px-2 py-0.5">
                        <AlertOctagon className="h-3 w-3 shrink-0" aria-hidden="true" />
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
              <Alert className="border-accent-warm bg-warn-bg text-warn-ink">
                <AlertTriangle className="h-5 w-5 text-warn-ink" aria-hidden="true" />
                <AlertTitle className="font-bold text-warn-ink">
                  Previous bedside guide marked stale — rebuild &amp; re-approve
                </AlertTitle>
                <AlertDescription className="mt-1 space-y-1 text-sm text-warn-ink">
                  <p>
                    Orders for Bed {selectedPatient.bed_number} changed after approval (
                    {selectedStaleLanguages
                      .map((code) => LANGUAGE_LABELS[code as SupportedLanguage] ?? code)
                      .join(", ")}
                    ). The family page hides stale instructions until a new draft passes the
                    safety gate and is approved below.
                  </p>
                </AlertDescription>
              </Alert>
            ) : null}

            <Card className="border-border">
              <CardHeader className="pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="text-xl [overflow-wrap:anywhere]">
                      Bed {selectedPatient.bed_number} - {selectedPatient.full_name}
                    </CardTitle>
                    <CardDescription className="mt-1 [overflow-wrap:anywhere]">
                      Age {selectedPatient.age} · {selectedPatient.uhid} · Preferred language:{" "}
                      {LANGUAGE_LABELS[selectedPatient.language as SupportedLanguage] ??
                        selectedPatient.language}
                    </CardDescription>
                  </div>
                  {(selectedPatient.allergies?.length ?? 0) > 0 ? (
                    <Badge variant="overdue" className="max-w-full shrink-0 gap-1.5 px-3 py-1.5 text-sm">
                      <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Allergy: {selectedPatient.allergies.join(", ")}
                    </Badge>
                  ) : (
                    <Badge variant="given" className="shrink-0 gap-1.5 px-3 py-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                  <Alert className="border-accent-warm bg-warn-bg text-warn-ink">
                    <AlertTriangle className="h-5 w-5 text-warn-ink" aria-hidden="true" />
                    <AlertTitle className="font-bold text-warn-ink">
                      Draft — confirm before saving
                    </AlertTitle>
                    <AlertDescription className="mt-1 space-y-1 text-sm text-warn-ink">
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

                <form
                  onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
                  noValidate
                  className="space-y-4"
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="drugName" className="text-sm font-semibold">
                        Drug name
                      </Label>
                      <Input
                        id="drugName"
                        className="h-12 border-border text-base"
                        placeholder="e.g. Paracetamol"
                        {...drugNameField}
                        onChange={(e) => {
                          void drugNameField.onChange(e);
                          setServerWarnings(null);
                          setAcknowledged(false);
                        }}
                      />
                      {form.formState.errors.drugName ? (
                        <p className="text-xs font-medium text-danger-ink">
                          {form.formState.errors.drugName.message}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="dose" className="text-sm font-semibold">
                        Dose
                      </Label>
                      <Input
                        id="dose"
                        className="h-12 border-border text-base"
                        placeholder="e.g. 500 mg"
                        {...form.register("dose")}
                      />
                      {form.formState.errors.dose ? (
                        <p className="text-xs font-medium text-danger-ink">
                          {form.formState.errors.dose.message}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="route" className="text-sm font-semibold">
                        Route
                      </Label>
                      <Controller
                        control={form.control}
                        name="route"
                        render={({ field }) => (
                          <Select.Root value={field.value} onValueChange={field.onChange}>
                            <Select.Trigger
                              id="route"
                              className="pressable flex min-h-12 w-full items-center justify-between gap-2 rounded-[10px] border border-border bg-white px-3 text-left text-base text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
                            >
                              <Select.Value />
                              <Select.Icon>
                                <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                              </Select.Icon>
                            </Select.Trigger>
                            <Select.Portal>
                              <Select.Content
                                position="popper"
                                sideOffset={4}
                                className="select-motion z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-border bg-white shadow-lg"
                              >
                                <Select.Viewport className="p-1">
                                  {ROUTE_OPTIONS.map((item) => (
                                    <Select.Item
                                      key={item}
                                      value={item}
                                      className="relative flex min-h-11 cursor-pointer items-center rounded-[8px] py-2 pr-3 pl-9 text-base text-ink outline-none select-none data-[highlighted]:bg-primary-soft"
                                    >
                                      <Select.ItemIndicator className="absolute left-3 inline-flex items-center text-primary">
                                        <Check className="h-4 w-4" aria-hidden="true" />
                                      </Select.ItemIndicator>
                                      <Select.ItemText>{item}</Select.ItemText>
                                    </Select.Item>
                                  ))}
                                </Select.Viewport>
                              </Select.Content>
                            </Select.Portal>
                          </Select.Root>
                        )}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="food" className="text-sm font-semibold">
                        Food timing
                      </Label>
                      <Controller
                        control={form.control}
                        name="food"
                        render={({ field }) => (
                          <Select.Root
                            value={field.value}
                            onValueChange={(value) => field.onChange(value as FoodTiming)}
                          >
                            <Select.Trigger
                              id="food"
                              className="pressable flex min-h-12 w-full items-center justify-between gap-2 rounded-[10px] border border-border bg-white px-3 text-left text-base text-ink focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none"
                            >
                              <Select.Value />
                              <Select.Icon>
                                <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                              </Select.Icon>
                            </Select.Trigger>
                            <Select.Portal>
                              <Select.Content
                                position="popper"
                                sideOffset={4}
                                className="select-motion z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-[10px] border border-border bg-white shadow-lg"
                              >
                                <Select.Viewport className="p-1">
                                  {FOOD_OPTIONS.map((item) => (
                                    <Select.Item
                                      key={item}
                                      value={item}
                                      className="relative flex min-h-11 cursor-pointer items-center rounded-[8px] py-2 pr-3 pl-9 text-base text-ink outline-none select-none data-[highlighted]:bg-primary-soft"
                                    >
                                      <Select.ItemIndicator className="absolute left-3 inline-flex items-center text-primary">
                                        <Check className="h-4 w-4" aria-hidden="true" />
                                      </Select.ItemIndicator>
                                      <Select.ItemText>
                                        {item === "before"
                                          ? "Before food"
                                          : item === "after"
                                            ? "After food"
                                            : "Any time"}
                                      </Select.ItemText>
                                    </Select.Item>
                                  ))}
                                </Select.Viewport>
                              </Select.Content>
                            </Select.Portal>
                          </Select.Root>
                        )}
                      />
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
                        className="h-12 border-border text-base"
                        {...form.register("days")}
                      />
                      {form.formState.errors.days ? (
                        <p className="text-xs font-medium text-danger-ink">
                          {form.formState.errors.days.message}
                        </p>
                      ) : null}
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
                              className="min-h-11 border-border text-xs font-semibold text-ink"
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
                      className="h-12 border-border text-base"
                      placeholder="08:00, 20:00"
                      {...form.register("timesText")}
                    />
                    {form.formState.errors.timesText ? (
                      <p className="text-xs font-medium text-danger-ink">
                        {form.formState.errors.timesText.message}
                      </p>
                    ) : null}
                  </div>

                  {visibleWarnings.length > 0 ? (
                    <Alert className="border-danger-border bg-danger-bg text-danger-ink">
                      <AlertTriangle className="h-5 w-5 text-danger-ink" aria-hidden="true" />
                      <AlertTitle className="font-bold text-danger-ink">
                        Blocking warning — simple name match (not an interaction checker)
                      </AlertTitle>
                      <AlertDescription className="mt-2 space-y-2 text-danger-ink">
                        <ul className="list-disc space-y-1 pl-5 text-sm">
                          {visibleWarnings.map((warning) => (
                            <li key={`${warning.kind}-${warning.label}`}>
                              <strong>{warning.label}:</strong> {warning.detail}
                            </li>
                          ))}
                        </ul>
                        <label className="mt-3 flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[10px] border border-danger-border bg-white px-3 py-2 text-sm font-semibold text-ink">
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
                    <Alert className="border-danger-border bg-danger-bg text-danger-ink">
                      <AlertDescription className="font-medium text-danger-ink">
                        {error}
                      </AlertDescription>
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

                  <Button
                    type="submit"
                    size="lg"
                    className="h-12 w-full sm:w-auto sm:px-8"
                    disabled={form.formState.isSubmitting}
                  >
                    {form.formState.isSubmitting
                      ? "Saving order..."
                      : visibleWarnings.length > 0
                        ? "Acknowledge & save order"
                        : "Confirm & save order"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-border">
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
                  <p className="text-sm text-muted-foreground">
                    No medication orders yet for this bed.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {patientOrders.map((order) => {
                      const isActive =
                        order.status === "prescribed" || order.status === "dispensed";
                      const orderLabel = `${order.drug_name} ${order.dose}`;
                      return (
                        <li
                          key={order.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-white p-4"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-bold [overflow-wrap:anywhere] text-ink">
                                {orderLabel}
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
                            <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                              {order.route} · {order.times.join(", ")} · {formatFoodTiming(order.food)} ·{" "}
                              {order.days} {order.days === 1 ? "day" : "days"}
                            </p>
                            <p className="text-xs [overflow-wrap:anywhere] text-muted-foreground tabular-nums">
                              Created {formatDateTimeIST(order.created_at)} IST
                              {order.collected_by_name
                                ? ` · Collected by ${order.collected_by_name}`
                                : ""}
                            </p>
                          </div>
                          {isActive ? (
                            <AlertDialog.Root
                              open={stopDialogOrderId === order.id}
                              onOpenChange={(open) =>
                                setStopDialogOrderId(open ? order.id : null)
                              }
                            >
                              <AlertDialog.Trigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-12 border-danger-border px-4 font-semibold text-danger-ink hover:bg-danger-bg"
                                  disabled={stoppingId === order.id}
                                >
                                  {stoppingId === order.id ? "Stopping..." : "Stop order"}
                                </Button>
                              </AlertDialog.Trigger>
                              <AlertDialog.Portal>
                                <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/50" />
                                <AlertDialog.Content className="dialog-motion fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-white p-6 shadow-xl focus:outline-none">
                                  <AlertDialog.Title className="text-lg font-bold [overflow-wrap:anywhere] text-ink">
                                    Stop {orderLabel} for Bed {selectedPatient.bed_number}?
                                  </AlertDialog.Title>
                                  <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                                    Remaining due doses will be cancelled and any approved bedside
                                    guide for this bed will be marked stale until re-approved.
                                  </AlertDialog.Description>
                                  <div className="mt-6 flex flex-wrap justify-end gap-3">
                                    <AlertDialog.Cancel asChild>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        disabled={stoppingId === order.id}
                                        className="min-h-12 border-border text-ink hover:bg-primary-soft"
                                      >
                                        Cancel
                                      </Button>
                                    </AlertDialog.Cancel>
                                    <AlertDialog.Action asChild>
                                      <Button
                                        type="button"
                                        variant="destructive"
                                        disabled={stoppingId === order.id}
                                        onClick={(e) => {
                                          e.preventDefault();
                                          void handleStopOrder(order.id, orderLabel);
                                        }}
                                        className="min-h-12"
                                      >
                                        {stoppingId === order.id ? "Stopping..." : "Stop order"}
                                      </Button>
                                    </AlertDialog.Action>
                                  </div>
                                </AlertDialog.Content>
                              </AlertDialog.Portal>
                            </AlertDialog.Root>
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
