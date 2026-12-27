"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { AlertDialog } from "radix-ui";
import { DictateButton } from "@/components/reception/dictate-button";
import { useRealtimeRefresh } from "@/components/use-realtime-refresh";
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarPlus,
  CheckCircle2,
  FileText,
  LogOut,
  Save,
  Search,
  XCircle,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/lib/constants";
import { formatDateTimeIST } from "@/lib/orders";
import {
  createAdmissionSchema,
  getDocumentChecklistWarnings,
  updateIdentitySchema,
} from "@/lib/reception";

export interface ReceptionAdmission {
  id: string;
  patient_id: string;
  bed_id: string;
  language: string;
  status: string;
  allergies: string[];
  admitting_diagnosis: string | null;
  clinically_cleared_at: string | null;
  discharge_ready_at: string | null;
  withdraw_reason: string | null;
  discharged_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  patient: {
    id: string;
    uhid: string;
    full_name: string;
    age: number;
    phone: string;
    attendant_name: string | null;
    attendant_phone: string | null;
  };
  bed_label: string;
  readyCategories: string[];
}

export interface ReceptionPatientOption {
  id: string;
  uhid: string;
  full_name: string;
  age: number;
  phone: string;
  attendant_name: string | null;
  attendant_phone: string | null;
}

export interface ReceptionBedOption {
  id: string;
  label: string;
}

interface ReceptionPatientsProps {
  admissions: ReceptionAdmission[];
  patients: ReceptionPatientOption[];
  beds: ReceptionBedOption[];
}

function statusBadge(status: string) {
  if (status === "admitted") return <Badge variant="dispensed">Admitted</Badge>;
  if (status === "discharged") return <Badge variant="given">Discharged</Badge>;
  return <Badge variant="neutral">Cancelled</Badge>;
}

function AdmissionCreateForm({
  patients,
  beds,
  activePatientIds,
  onCreated,
}: {
  patients: ReceptionPatientOption[];
  beds: ReceptionBedOption[];
  activePatientIds: Set<string>;
  onCreated: (admissionId: string) => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"new" | "returning">("new");
  const [patientSearch, setPatientSearch] = useState("");
  const [patientId, setPatientId] = useState("");
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [attendantName, setAttendantName] = useState("");
  const [attendantPhone, setAttendantPhone] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>("hi-IN");
  const [bedId, setBedId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const returningPatients = useMemo(() => {
    const query = patientSearch.trim().toLowerCase();
    return patients
      .filter((patient) => !activePatientIds.has(patient.id))
      .filter((patient) => {
        if (!query) return true;
        return (
          patient.full_name.toLowerCase().includes(query) ||
          patient.uhid.toLowerCase().includes(query) ||
          patient.phone.toLowerCase().includes(query)
        );
      });
  }, [patients, activePatientIds, patientSearch]);

  async function submit() {
    setError(null);
    const payload = {
      patientId: mode === "returning" ? patientId || null : null,
      fullName,
      age: mode === "new" ? Number(age) : null,
      phone,
      attendantName,
      attendantPhone,
      language,
      bedId,
    };
    const parsed = createAdmissionSchema.safeParse(payload);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check admission fields.";
      setError(msg);
      toast.error(msg);
      return;
    }
    if (mode === "returning" && !patientId) {
      const msg = "Select a returning patient.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/reception/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        admissionId?: string;
        uhid?: string;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.admissionId) {
        const msg = data.error ?? "Could not create admission.";
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Admitted ${data.uhid ?? "patient"}.`);
      setFullName("");
      setAge("");
      setPhone("");
      setAttendantName("");
      setAttendantPhone("");
      setPatientId("");
      setBedId("");
      setPatientSearch("");
      onCreated(data.admissionId);
      router.refresh();
    } catch {
      const msg = "Network error while creating admission.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarPlus className="h-5 w-5 text-brand" aria-hidden="true" />
          Admit patient
        </CardTitle>
        <CardDescription>
          New patients receive an auto-generated UHID (SJ-YYYY-#####). Returning patients get a
          new stay episode without leaking old clinical data.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 rounded-[14px] border border-border-soft bg-canvas p-1.5">
          <button
            type="button"
            onClick={() => setMode("new")}
            aria-pressed={mode === "new"}
            className={`min-h-[44px] rounded-[10px] text-sm font-semibold ${
              mode === "new" ? "bg-surface text-brand shadow-sm" : "text-muted-foreground"
            }`}
          >
            New patient
          </button>
          <button
            type="button"
            onClick={() => setMode("returning")}
            aria-pressed={mode === "returning"}
            className={`min-h-[44px] rounded-[10px] text-sm font-semibold ${
              mode === "returning" ? "bg-surface text-brand shadow-sm" : "text-muted-foreground"
            }`}
          >
            Returning patient
          </button>
        </div>

        {mode === "returning" ? (
          <div className="space-y-2">
            <Label htmlFor="returning-search">Search returning patients</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="returning-search"
                value={patientSearch}
                onChange={(event) => setPatientSearch(event.target.value)}
                placeholder="Name, UHID, or phone"
                className="pl-9"
              />
            </div>
            <select
              aria-label="Returning patient"
              value={patientId}
              onChange={(event) => setPatientId(event.target.value)}
              className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="">Select patient…</option>
              {returningPatients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.full_name} · {patient.uhid} · {patient.age}y · {patient.phone}
                </option>
              ))}
            </select>
            {returningPatients.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No returning patients without an active stay match.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-brand/20 bg-primary-soft px-3 py-2">
              <span className="text-xs font-medium text-ink">
                Speak patient name, age, phone, attendant &amp; language (draft prefill only).
              </span>
              <DictateButton
                target="admission"
                label="Dictate intake"
                disabled={submitting}
                onResult={(res) => {
                  const draft = res.admissionDraft;
                  if (!draft) {
                    toast.error("Could not extract patient fields. Enter them manually.");
                    return;
                  }
                  const filled: string[] = [];
                  if (draft.fullName) {
                    setFullName(draft.fullName);
                    filled.push("name");
                  }
                  if (draft.age !== null) {
                    setAge(String(draft.age));
                    filled.push("age");
                  }
                  if (draft.phone) {
                    setPhone(draft.phone);
                    filled.push("phone");
                  }
                  if (draft.attendantName) {
                    setAttendantName(draft.attendantName);
                    filled.push("attendant");
                  }
                  if (draft.attendantPhone) {
                    setAttendantPhone(draft.attendantPhone);
                    filled.push("attendant phone");
                  }
                  if (draft.language) {
                    setLanguage(draft.language);
                    filled.push("language");
                  }
                  toast.success(
                    `Prefilled ${filled.join(", ")} (draft). Review every field before admitting.`,
                  );
                }}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="admit-full-name">Full name</Label>
              <Input
                id="admit-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="e.g. Asha Devi"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admit-age">Age</Label>
              <Input
                id="admit-age"
                type="number"
                inputMode="numeric"
                min={0}
                max={130}
                value={age}
                onChange={(event) => setAge(event.target.value)}
                placeholder="58"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admit-phone">Phone</Label>
              <Input
                id="admit-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+91-90000-00000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admit-attendant">Attendant name (optional)</Label>
              <Input
                id="admit-attendant"
                value={attendantName}
                onChange={(event) => setAttendantName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admit-attendant-phone">Attendant phone (optional)</Label>
              <Input
                id="admit-attendant-phone"
                value={attendantPhone}
                onChange={(event) => setAttendantPhone(event.target.value)}
              />
            </div>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="admit-language">Preferred language</Label>
            <select
              id="admit-language"
              value={language}
              onChange={(event) => setLanguage(event.target.value as SupportedLanguage)}
              className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
            >
              {SUPPORTED_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]} ({code})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="admit-bed">Available bed</Label>
            <select
              id="admit-bed"
              value={bedId}
              onChange={(event) => setBedId(event.target.value)}
              className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
            >
              <option value="">Select bed…</option>
              {beds.map((bed) => (
                <option key={bed.id} value={bed.id}>
                  Bed {bed.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-[12px] border border-warn-border bg-warn-bg px-3.5 py-3 text-xs font-medium text-warn-ink">
          Missing ID proof and signed admission/consent are checklist warnings only. They never
          block admission, clinical clearance, or discharge. Upload documents after admission.
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <Button type="button" size="lg" disabled={submitting} onClick={() => void submit()}>
          {submitting ? "Admitting…" : "Create admission"}
        </Button>
      </CardContent>
    </Card>
  );
}

function AdmissionDetail({
  admission,
  beds,
  activeAdmissions,
  onDone,
}: {
  admission: ReceptionAdmission;
  beds: ReceptionBedOption[];
  activeAdmissions: ReceptionAdmission[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState(admission.patient.full_name);
  const [age, setAge] = useState(String(admission.patient.age));
  const [phone, setPhone] = useState(admission.patient.phone);
  const [attendantName, setAttendantName] = useState(admission.patient.attendant_name ?? "");
  const [attendantPhone, setAttendantPhone] = useState(admission.patient.attendant_phone ?? "");
  const [language, setLanguage] = useState<SupportedLanguage>(
    (SUPPORTED_LANGUAGES.includes(admission.language as SupportedLanguage)
      ? admission.language
      : "hi-IN") as SupportedLanguage,
  );
  const [transferBedId, setTransferBedId] = useState("");
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const warnings = getDocumentChecklistWarnings(admission.readyCategories);
  const isAdmitted = admission.status === "admitted";
  const transferableBeds = beds.filter(
    (bed) =>
      bed.id !== admission.bed_id &&
      !activeAdmissions.some((stay) => stay.bed_id === bed.id),
  );

  async function runAction(kind: string, url: string, body?: object) {
    setError(null);
    setSubmitting(kind);
    try {
      const response = await fetch(url, {
        method: kind === "identity" ? "POST" : "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Action failed.";
        setError(msg);
        toast.error(msg);
        return;
      }
      if (kind === "identity") toast.success("Patient identity updated.");
      if (kind === "transfer") {
        toast.success("Bed transferred.");
        setTransferBedId("");
      }
      if (kind === "cancel") toast.success("Stay cancelled and bed freed.");
      if (kind === "discharge") toast.success("Patient discharged. QR links revoked and bed freed.");
      onDone();
      router.refresh();
    } catch {
      const msg = "Network error while updating admission.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(null);
    }
  }

  async function saveIdentity() {
    const parsed = updateIdentitySchema.safeParse({
      fullName,
      age: Number(age),
      phone,
      attendantName,
      attendantPhone,
      language,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check identity fields.";
      setError(msg);
      toast.error(msg);
      return;
    }
    await runAction("identity", `/api/reception/admissions/${admission.id}/identity`, parsed.data);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle>
                Bed {admission.bed_label} · {admission.patient.full_name}
              </CardTitle>
              <CardDescription className="mt-1 font-mono">
                {admission.patient.uhid} · {admission.language} · Stay{" "}
                {formatDateTimeIST(admission.created_at)} IST
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusBadge(admission.status)}
              {admission.clinically_cleared_at ? (
                <Badge variant="given">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Clinically cleared
                </Badge>
              ) : (
                <Badge variant="prescribed">Clearance pending</Badge>
              )}
              {admission.discharge_ready_at ? (
                <Badge variant="given">Discharge-ready</Badge>
              ) : null}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          {warnings.length > 0 ? (
            <Alert className="border-warn-border bg-warn-bg text-warn-ink">
              <AlertTriangle className="h-4 w-4 text-warn-ink" aria-hidden="true" />
              <AlertTitle className="text-sm font-bold text-warn-ink">
                Document checklist warnings (non-blocking)
              </AlertTitle>
              <AlertDescription className="space-y-1 text-sm text-warn-ink">
                {warnings.map((warning) => (
                  <p key={warning.kind}>
                    <strong>{warning.label}:</strong> {warning.detail}
                  </p>
                ))}
              </AlertDescription>
            </Alert>
          ) : (
            <p className="text-xs font-medium text-success-ink">
              ID proof and signed admission/consent are on file.
            </p>
          )}

          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-[12px] border border-border-soft bg-canvas p-3">
              <p className="text-xs font-semibold text-muted-foreground">Allergies (clinical)</p>
              <p className="mt-1 font-medium text-ink">
                {admission.allergies.length > 0 ? admission.allergies.join(", ") : "None recorded"}
              </p>
            </div>
            <div className="rounded-[12px] border border-border-soft bg-canvas p-3">
              <p className="text-xs font-semibold text-muted-foreground">Admitting diagnosis</p>
              <p className="mt-1 font-medium text-ink">
                {admission.admitting_diagnosis ?? "Pending doctor/nurse clearance"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/reception/documents">
                <FileText className="h-4 w-4" aria-hidden="true" />
                Manage documents
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Patient identity</CardTitle>
          <CardDescription>
            UHID <span className="font-mono">{admission.patient.uhid}</span> is immutable.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="detail-full-name">Full name</Label>
              <Input
                id="detail-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-age">Age</Label>
              <Input
                id="detail-age"
                type="number"
                inputMode="numeric"
                min={0}
                max={130}
                value={age}
                onChange={(event) => setAge(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-phone">Phone</Label>
              <Input
                id="detail-phone"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-attendant">Attendant name</Label>
              <Input
                id="detail-attendant"
                value={attendantName}
                onChange={(event) => setAttendantName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-attendant-phone">Attendant phone</Label>
              <Input
                id="detail-attendant-phone"
                value={attendantPhone}
                onChange={(event) => setAttendantPhone(event.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="detail-language">Stay language</Label>
              <select
                id="detail-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as SupportedLanguage)}
                className="min-h-[48px] w-full rounded-[10px] border border-border bg-surface px-3 text-base text-ink"
              >
                {SUPPORTED_LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_LABELS[code]} ({code})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Button
            type="button"
            disabled={submitting !== null}
            onClick={() => void saveIdentity()}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {submitting === "identity" ? "Saving…" : "Save identity"}
          </Button>
        </CardContent>
      </Card>

      {isAdmitted ? (
        <Card>
          <CardHeader>
            <CardTitle>Bed transfer, cancellation & discharge</CardTitle>
            <CardDescription>
              Discharge runs only after doctor readiness and rechecks all gates atomically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="transfer-bed">Transfer to another empty bed</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  id="transfer-bed"
                  value={transferBedId}
                  onChange={(event) => setTransferBedId(event.target.value)}
                  disabled={Boolean(admission.discharge_ready_at)}
                  className="min-h-[48px] flex-1 rounded-[10px] border border-border bg-surface px-3 text-base text-ink disabled:opacity-60"
                >
                  <option value="">Select bed…</option>
                  {transferableBeds.map((bed) => (
                    <option key={bed.id} value={bed.id}>
                      Bed {bed.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !transferBedId ||
                    submitting !== null ||
                    Boolean(admission.discharge_ready_at)
                  }
                  onClick={() =>
                    void runAction("transfer", `/api/reception/admissions/${admission.id}/transfer`, {
                      bedId: transferBedId,
                    })
                  }
                >
                  <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                  {submitting === "transfer" ? "Transferring…" : "Transfer bed"}
                </Button>
              </div>
              {admission.discharge_ready_at ? (
                <p className="text-xs text-warn-ink">
                  Transfer locked while discharge-ready. Doctor must withdraw readiness first.
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-border-soft pt-4">
              {!admission.clinically_cleared_at ? (
                <AlertDialog.Root>
                  <AlertDialog.Trigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={submitting !== null}
                      className="border-danger-border text-danger-ink hover:bg-danger-bg"
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      Cancel mistaken admission
                    </Button>
                  </AlertDialog.Trigger>
                  <AlertDialog.Portal>
                    <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
                    <AlertDialog.Content className="dialog-motion prana-shadow-dialog fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-surface p-6">
                      <AlertDialog.Title className="font-display text-xl font-semibold text-ink">
                        Cancel admission for {admission.patient.full_name}?
                      </AlertDialog.Title>
                      <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                        Only allowed before clinical clearance, with no orders, guides, links, or
                        family questions. The bed is freed; any documents stay under this cancelled
                        stay read-only.
                      </AlertDialog.Description>
                      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                        <AlertDialog.Cancel asChild>
                          <Button type="button" variant="outline">
                            Keep admission
                          </Button>
                        </AlertDialog.Cancel>
                        <AlertDialog.Action asChild>
                          <Button
                            type="button"
                            variant="destructive"
                            onClick={(event) => {
                              event.preventDefault();
                              void runAction(
                                "cancel",
                                `/api/reception/admissions/${admission.id}/cancel`,
                              );
                            }}
                          >
                            Cancel admission
                          </Button>
                        </AlertDialog.Action>
                      </div>
                    </AlertDialog.Content>
                  </AlertDialog.Portal>
                </AlertDialog.Root>
              ) : null}

              {admission.discharge_ready_at ? (
                <AlertDialog.Root>
                  <AlertDialog.Trigger asChild>
                    <Button type="button" disabled={submitting !== null}>
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Execute discharge
                    </Button>
                  </AlertDialog.Trigger>
                  <AlertDialog.Portal>
                    <AlertDialog.Overlay className="overlay-motion fixed inset-0 z-50 bg-ink/45" />
                    <AlertDialog.Content className="dialog-motion prana-shadow-dialog fixed top-1/2 left-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-[22px] border border-border bg-surface p-6">
                      <AlertDialog.Title className="font-display text-xl font-semibold text-ink">
                        Discharge {admission.patient.full_name} from Bed {admission.bed_label}?
                      </AlertDialog.Title>
                      <AlertDialog.Description className="mt-2 text-sm text-muted-foreground">
                        Discharge revokes all QR links, marks guides stale, closes unanswered family
                        questions, frees the bed, and leaves reception queries open.
                      </AlertDialog.Description>
                      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                        <AlertDialog.Cancel asChild>
                          <Button type="button" variant="outline">
                            Not yet
                          </Button>
                        </AlertDialog.Cancel>
                        <AlertDialog.Action asChild>
                          <Button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault();
                              void runAction(
                                "discharge",
                                `/api/reception/admissions/${admission.id}/discharge`,
                              );
                            }}
                          >
                            Execute discharge
                          </Button>
                        </AlertDialog.Action>
                      </div>
                    </AlertDialog.Content>
                  </AlertDialog.Portal>
                </AlertDialog.Root>
              ) : admission.clinically_cleared_at ? (
                <p className="text-xs text-muted-foreground">
                  Waiting for doctor to mark this stay discharge-ready.
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Doctor or nurse must clinically clear this stay before it can be cancelled or
                  discharged.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Alert className="border-border bg-canvas">
          <AlertDescription>
            This stay is {admission.status}. Documents and history stay attached to this stay.
            {admission.discharged_at
              ? ` Discharged ${formatDateTimeIST(admission.discharged_at)} IST.`
              : ""}
            {admission.cancelled_at
              ? ` Cancelled ${formatDateTimeIST(admission.cancelled_at)} IST.`
              : ""}
          </AlertDescription>
        </Alert>
      )}

      {admission.withdraw_reason ? (
        <p className="text-xs text-muted-foreground">
          Last discharge-readiness withdrawal reason: {admission.withdraw_reason}
        </p>
      ) : null}
    </div>
  );
}

export function ReceptionPatients({ admissions, patients, beds }: ReceptionPatientsProps) {
  useRealtimeRefresh(
    ["admissions", "ward_beds", "patient_documents", "patient_document_versions"],
    "reception-patients-updates",
  );
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeAdmissions = useMemo(
    () =>
      admissions
        .filter((admission) => admission.status === "admitted")
        .sort((a, b) =>
          a.bed_label.localeCompare(b.bed_label, undefined, { numeric: true }),
        ),
    [admissions],
  );
  const recentAdmissions = admissions.filter((admission) => admission.status !== "admitted");
  const activePatientIds = useMemo(
    () => new Set(activeAdmissions.map((stay) => stay.patient_id)),
    [activeAdmissions],
  );
  const emptyBeds = beds.filter(
    (bed) => !activeAdmissions.some((stay) => stay.bed_id === bed.id),
  );

  const selectedAdmission =
    admissions.find((admission) => admission.id === selectedId) ??
    activeAdmissions[0] ??
    admissions[0] ??
    null;

  const search = query.trim().toLowerCase();
  const matches = (admission: ReceptionAdmission) => {
    if (!search) return true;
    return (
      admission.patient.full_name.toLowerCase().includes(search) ||
      admission.patient.uhid.toLowerCase().includes(search) ||
      admission.patient.phone.toLowerCase().includes(search) ||
      admission.bed_label.toLowerCase().includes(search)
    );
  };
  const filteredActive = activeAdmissions.filter(matches);
  const filteredRecent = recentAdmissions.filter(matches);

  return (
    <div className="space-y-5 pb-10">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
          Patients &amp; beds
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          Register, admit, correct identity, transfer beds, cancel before clinical clearance, and
          execute doctor-cleared discharge.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <AdmissionCreateForm
            patients={patients}
            beds={emptyBeds}
            activePatientIds={activePatientIds}
            onCreated={(admissionId) => setSelectedId(admissionId)}
          />

          <Card>
            <CardHeader>
              <CardTitle>Active stays</CardTitle>
              <CardDescription>
                {filteredActive.length} admitted stay{filteredActive.length === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Search stays by patient, UHID, phone, or bed"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name, UHID, phone, bed"
                  className="pl-9"
                />
              </div>
              {filteredActive.length === 0 ? (
                <p className="text-sm text-muted-foreground">No admitted stays match.</p>
              ) : (
                <ul className="space-y-2">
                  {filteredActive.map((admission) => {
                    const active = selectedAdmission?.id === admission.id;
                    return (
                      <li key={admission.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(admission.id)}
                          className={`pressable w-full rounded-[14px] border px-3.5 py-3 text-left ${
                            active
                              ? "border-primary/50 bg-primary-soft"
                              : "border-border-soft bg-canvas hover:bg-surface-alt"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-ink">
                              Bed {admission.bed_label} · {admission.patient.full_name}
                            </span>
                            <span className="flex flex-wrap gap-1.5">
                              {admission.discharge_ready_at ? (
                                <Badge variant="given">Discharge-ready</Badge>
                              ) : admission.clinically_cleared_at ? (
                                <Badge variant="dispensed">Cleared</Badge>
                              ) : (
                                <Badge variant="prescribed">Pending clearance</Badge>
                              )}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-xs text-muted-foreground">
                            {admission.patient.uhid} · {admission.language}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          {selectedAdmission ? (
            <AdmissionDetail
              key={selectedAdmission.id}
              admission={selectedAdmission}
              beds={beds}
              activeAdmissions={activeAdmissions}
              onDone={() => undefined}
            />
          ) : (
            <Card>
              <CardContent className="py-8 text-sm text-muted-foreground">
                Admit a patient or select an active stay to manage identity, bed, cancellation, or
                discharge.
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {filteredRecent.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Discharged &amp; cancelled stays</CardTitle>
            <CardDescription>
              Old stays stay attached to the same UHID and never leak clinical data into a new
              admission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {filteredRecent.map((admission) => (
                <li key={admission.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(admission.id)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border-soft bg-canvas px-3.5 py-3 text-left hover:bg-surface-alt"
                  >
                    <span className="text-sm font-semibold text-ink">
                      {admission.patient.full_name} · {admission.patient.uhid}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        Bed {admission.bed_label}
                      </span>
                      {statusBadge(admission.status)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
