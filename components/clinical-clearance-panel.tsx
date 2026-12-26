"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertOctagon, CheckCircle2, Loader2, Save, ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { findAllergyConflicts } from "@/lib/orders";
import { clearClinicalSchema } from "@/lib/reception";

interface ClinicalClearancePanelProps {
  admissionId: string;
  bedNumber: string;
  patientName: string;
  allergies: string[];
  admittingDiagnosis: string | null;
  clinicallyClearedAt: string | null;
  activeDrugNames: string[];
}

function parseAllergiesInput(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function ClinicalClearancePanel({
  admissionId,
  bedNumber,
  patientName,
  allergies,
  admittingDiagnosis,
  clinicallyClearedAt,
  activeDrugNames,
}: ClinicalClearancePanelProps) {
  const router = useRouter();
  const [allergiesInput, setAllergiesInput] = useState(allergies.join(", "));
  const [diagnosis, setDiagnosis] = useState(admittingDiagnosis ?? "");
  const [activeDrugs, setActiveDrugs] = useState(activeDrugNames);
  const [clearedAt, setClearedAt] = useState(clinicallyClearedAt);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedAllergies = parseAllergiesInput(allergiesInput);
  const conflicts = findAllergyConflicts(parsedAllergies, activeDrugs);

  async function save() {
    setError(null);
    const parsed = clearClinicalSchema.safeParse({
      allergies: parsedAllergies,
      diagnosis,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message ?? "Check clinical fields.";
      setError(msg);
      toast.error(msg);
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/admissions/${admissionId}/clinical-clearance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const payload = (await response.json()) as {
        ok?: boolean;
        allergies?: string[];
        admittingDiagnosis?: string;
        activeDrugs?: string[];
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        const msg = payload.error ?? "Could not save clinical clearance.";
        setError(msg);
        toast.error(msg);
        return;
      }
      setActiveDrugs(payload.activeDrugs ?? []);
      setClearedAt(new Date().toISOString());
      toast.success(`Clinical details saved and cleared for Bed ${bedNumber}.`);
      router.refresh();
    } catch {
      const msg = "Network error while saving clinical clearance.";
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Clinical clearance · Bed {bedNumber}</CardTitle>
            <CardDescription className="mt-1">
              Doctor or nurse verifies allergies and admitting diagnosis for {patientName}. Orders,
              guides, and QR links stay locked until cleared.
            </CardDescription>
          </div>
          {clearedAt ? (
            <Badge variant="given" className="px-3 py-1">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clinically cleared
            </Badge>
          ) : (
            <Badge variant="prescribed" className="px-3 py-1">
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Clearance pending
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {conflicts.length > 0 ? (
          <Alert variant="destructive">
            <AlertOctagon className="h-5 w-5" aria-hidden="true" />
            <AlertTitle>Recorded allergy matches an active drug</AlertTitle>
            <AlertDescription className="space-y-1 text-sm">
              {conflicts.map((warning) => (
                <p key={`${warning.kind}-${warning.label}`}>{warning.detail}</p>
              ))}
              <p className="text-xs font-semibold">
                Simple name match (not an interaction checker). Review before continuing.
              </p>
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`allergies-${admissionId}`}>Allergies (comma separated)</Label>
            <Input
              id={`allergies-${admissionId}`}
              value={allergiesInput}
              onChange={(event) => setAllergiesInput(event.target.value)}
              placeholder="e.g. Penicillin, Sulfa drugs"
              disabled={saving}
            />
            <p className="text-xs text-muted-foreground">
              Leave blank if no known allergies. Read-only for reception.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`diagnosis-${admissionId}`}>Admitting diagnosis</Label>
            <Textarea
              id={`diagnosis-${admissionId}`}
              rows={2}
              value={diagnosis}
              onChange={(event) => setDiagnosis(event.target.value)}
              placeholder="Working diagnosis for this stay"
              disabled={saving}
            />
          </div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Active drugs checked: {activeDrugs.length > 0 ? activeDrugs.join(", ") : "none"}
          </p>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {clearedAt ? "Update clinical details" : "Save & clear for treatment"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
