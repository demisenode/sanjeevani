"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Activity, CheckCircle2, ClipboardList, Save } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createClinicalNoteSchema } from "@/lib/clinical-notes";
import { formatDateTimeIST } from "@/lib/orders";

export interface NurseClinicalNote {
  id: string;
  bp_systolic: number | null;
  bp_diastolic: number | null;
  pulse: number | null;
  temp_c: number | string | null;
  spo2: number | null;
  note_text: string | null;
  created_at: string;
  author_name: string;
}

interface NurseClinicalNotesProps {
  patient: {
    id: string;
    bed_number: string;
    full_name: string;
  };
  notes: NurseClinicalNote[] | null;
}

function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

function formatTemp(value: number | string | null): string | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) return String(value);
  return `${parsed.toFixed(1)} °C`;
}

export function NurseClinicalNotes({ patient, notes }: NurseClinicalNotesProps) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  const [bpSystolic, setBpSystolic] = useState("");
  const [bpDiastolic, setBpDiastolic] = useState("");
  const [pulse, setPulse] = useState("");
  const [tempC, setTempC] = useState("");
  const [spo2, setSpo2] = useState("");
  const [noteText, setNoteText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function resetForm() {
    setBpSystolic("");
    setBpDiastolic("");
    setPulse("");
    setTempC("");
    setSpo2("");
    setNoteText("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);

    const payload = {
      patientId: patient.id,
      bpSystolic: parseOptionalNumber(bpSystolic),
      bpDiastolic: parseOptionalNumber(bpDiastolic),
      pulse: parseOptionalNumber(pulse),
      tempC: parseOptionalNumber(tempC),
      spo2: parseOptionalNumber(spo2),
      noteText: noteText.trim() ? noteText.trim() : null,
    };

    const parsed = createClinicalNoteSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the vitals and handoff note fields.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/clinical-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(data.error ?? "Could not save vitals and handoff note.");
        return;
      }
      setSuccess(`Saved vitals / handoff note for Bed ${patient.bed_number}.`);
      resetForm();
      router.refresh();
    } catch {
      setError("Network error while saving vitals and handoff note.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="border-[#CBD5E1]">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Activity className="h-5 w-5 text-[#0B5CAD]" aria-hidden="true" />
              Vitals &amp; handoff note — Bed {patient.bed_number}
            </CardTitle>
            <CardDescription className="mt-1">
              Record vitals and shift handoff notes for {patient.full_name}. Saved notes update
              live for staff via Realtime.
            </CardDescription>
          </div>
          {notes && <Badge variant="neutral">{notes.length} recent</Badge>}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="bpSystolic" className="text-sm font-semibold">
                BP systolic (mmHg)
              </Label>
              <Input
                id="bpSystolic"
                disabled={submitting}
                type="number"
                inputMode="numeric"
                min={40}
                max={300}
                placeholder="120"
                className="h-[52px] text-base"
                value={bpSystolic}
                onChange={(e) => setBpSystolic(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bpDiastolic" className="text-sm font-semibold">
                BP diastolic (mmHg)
              </Label>
              <Input
                id="bpDiastolic"
                disabled={submitting}
                type="number"
                inputMode="numeric"
                min={20}
                max={200}
                placeholder="80"
                className="h-[52px] text-base"
                value={bpDiastolic}
                onChange={(e) => setBpDiastolic(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pulse" className="text-sm font-semibold">
                Pulse (bpm)
              </Label>
              <Input
                id="pulse"
                disabled={submitting}
                type="number"
                inputMode="numeric"
                min={20}
                max={250}
                placeholder="78"
                className="h-[52px] text-base"
                value={pulse}
                onChange={(e) => setPulse(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tempC" className="text-sm font-semibold">
                Temp (°C)
              </Label>
              <Input
                id="tempC"
                disabled={submitting}
                type="number"
                inputMode="decimal"
                min={30}
                max={45}
                step={0.1}
                placeholder="37.0"
                className="h-[52px] text-base"
                value={tempC}
                onChange={(e) => setTempC(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="spo2" className="text-sm font-semibold">
                SpO2 (%)
              </Label>
              <Input
                id="spo2"
                disabled={submitting}
                type="number"
                inputMode="numeric"
                min={50}
                max={100}
                placeholder="98"
                className="h-[52px] text-base"
                value={spo2}
                onChange={(e) => setSpo2(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="noteText" className="text-sm font-semibold">
              Handoff note
            </Label>
            <Textarea
              id="noteText"
              disabled={submitting}
              rows={3}
              maxLength={2000}
              placeholder="e.g. Ate breakfast, no vomiting, mild fever since morning. Next shift: monitor temperature."
              className="min-h-[88px] rounded-[10px] border-[#CBD5E1] bg-white text-base"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
            />
          </div>

          {error ? (
            <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
              <AlertDescription className="font-medium text-[#991B1B]">{error}</AlertDescription>
            </Alert>
          ) : null}

          {success ? (
            <Alert className="border-[#047857] bg-[#D1FAE5] text-[#065F46]">
              <CheckCircle2 className="h-4 w-4 text-[#065F46]" aria-hidden="true" />
              <AlertDescription className="font-medium text-[#065F46]">
                {success}
              </AlertDescription>
            </Alert>
          ) : null}

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="h-[52px] gap-2 rounded-[10px] bg-[#0B5CAD] px-6 text-base font-semibold text-white hover:bg-[#094A8C]"
          >
            <Save className="h-5 w-5" aria-hidden="true" />
            {submitting ? "Saving..." : "Save vitals & handoff note"}
          </Button>
        </form>

        <div className="space-y-2.5 border-t border-[#CBD5E1] pt-4">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#0F172A]">
            <ClipboardList className="h-4 w-4 text-[#475569]" aria-hidden="true" />
            Recent notes for Bed {patient.bed_number}
          </h3>
          {notes === null ? (
            <div className="space-y-2">
              <Alert className="border-[#FECACA] bg-[#FEE2E2] text-[#991B1B]">
                <AlertDescription className="font-medium text-[#991B1B]">
                  Could not load recent notes for this bed.
                </AlertDescription>
              </Alert>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={retrying}
                onClick={() => startRetry(() => router.refresh())}
              >
                {retrying ? "Retrying..." : "Retry loading notes"}
              </Button>
            </div>
          ) : notes.length === 0 ? (
            <p className="text-base text-[#475569]">
              No vitals or handoff notes recorded yet for this bed.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {notes.map((note) => {
                const vitalItems = [
                  note.bp_systolic !== null && note.bp_diastolic !== null
                    ? `BP ${note.bp_systolic}/${note.bp_diastolic} mmHg`
                    : null,
                  note.pulse !== null ? `Pulse ${note.pulse} bpm` : null,
                  note.temp_c !== null ? `Temp ${formatTemp(note.temp_c)}` : null,
                  note.spo2 !== null ? `SpO2 ${note.spo2}%` : null,
                ].filter((item): item is string => item !== null);

                return (
                  <li
                    key={note.id}
                    className="space-y-2 rounded-xl border border-[#CBD5E1] bg-white p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">
                        {note.author_name}
                      </span>
                      <span className="text-xs text-[#475569]">
                        {formatDateTimeIST(note.created_at)} IST
                      </span>
                    </div>
                    {vitalItems.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {vitalItems.map((item) => (
                          <Badge key={item} variant="dispensed">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                    {note.note_text ? (
                      <p className="whitespace-pre-line text-base text-[#0F172A]">
                        {note.note_text}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
