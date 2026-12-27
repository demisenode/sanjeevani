"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, BedDouble, Plus, Wrench } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readJsonSafe, type AdminBedRow, type BedStatus } from "@/lib/admin";

export function AdminBedsPanel() {
  const [beds, setBeds] = useState<AdminBedRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [ward, setWard] = useState("General Ward");
  const [saving, setSaving] = useState(false);
  const [busyWard, setBusyWard] = useState<string | null>(null);
  const [busyBedId, setBusyBedId] = useState<string | null>(null);

  const loadBeds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/beds", { cache: "no-store" });
      const body = await readJsonSafe<{ beds?: AdminBedRow[]; error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Failed to load beds (HTTP ${res.status}).`);
        return;
      }
      setBeds(body?.beds ?? []);
    } catch {
      setError("Network error while loading beds.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadBeds();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadBeds]);

  const groupedByWard = useMemo(() => {
    const map = new Map<string, AdminBedRow[]>();
    for (const bed of beds) {
      const list = map.get(bed.ward) ?? [];
      list.push(bed);
      map.set(bed.ward, list);
    }
    return Array.from(map.entries());
  }, [beds]);

  async function handleCreateBed(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/beds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, ward }),
      });
      const body = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not create bed (HTTP ${res.status}).`);
        return;
      }
      setLabel("");
      await loadBeds();
    } catch {
      setError("Network error while creating bed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRenameWard(currentWard: string, wardBeds: AdminBedRow[]) {
    const nextWard = window.prompt(`Rename ward "${currentWard}" to:`, currentWard);
    if (!nextWard || !nextWard.trim() || nextWard.trim() === currentWard) return;
    setError(null);
    setBusyWard(currentWard);
    let updatedCount = 0;
    try {
      for (const bed of wardBeds) {
        const res = await fetch(`/api/admin/beds/${bed.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ward: nextWard.trim() }),
        });
        if (!res.ok) {
          const body = await readJsonSafe<{ error?: string }>(res);
          const partial = updatedCount > 0 ? ` (${updatedCount}/${wardBeds.length} beds updated.)` : "";
          setError(`${body?.error ?? `Could not rename ward (HTTP ${res.status}).`}${partial}`);
          break;
        }
        updatedCount += 1;
      }
      await loadBeds();
    } catch {
      const partial = updatedCount > 0 ? ` (${updatedCount}/${wardBeds.length} beds updated.)` : "";
      setError(`Network error while renaming ward.${partial}`);
    } finally {
      setBusyWard(null);
    }
  }

  async function handleSetStatus(bed: AdminBedRow, status: BedStatus) {
    let maintenanceReason: string | undefined;
    if (status === "maintenance") {
      const input = window.prompt(`Maintenance reason for bed ${bed.label}:`, "Scheduled sanitization");
      if (!input || !input.trim()) return;
      maintenanceReason = input.trim();
    }
    setError(null);
    setBusyBedId(bed.id);
    try {
      const res = await fetch(`/api/admin/beds/${bed.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, maintenanceReason }),
      });
      const body = await readJsonSafe<{ error?: string }>(res);
      if (!res.ok) {
        setError(body?.error ?? `Could not update bed status (HTTP ${res.status}).`);
        return;
      }
      await loadBeds();
    } catch {
      setError("Network error while updating bed status.");
    } finally {
      setBusyBedId(null);
    }
  }

  return (
    <div className="space-y-5">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="rounded-[14px] border-border-soft bg-surface">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-ink">
            <Plus className="h-5 w-5 text-brand" aria-hidden="true" />
            Add bed
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateBed} className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="bed-label">Bed label</Label>
              <Input id="bed-label" required placeholder="106" value={label} onChange={(e) => setLabel(e.target.value)} className="min-h-[48px]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bed-ward">Ward</Label>
              <Input id="bed-ward" required placeholder="General Ward" value={ward} onChange={(e) => setWard(e.target.value)} className="min-h-[48px]" />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={saving} className="min-h-[48px] w-full">
                {saving ? "Adding..." : "Add bed"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading wards & beds...</p>
      ) : groupedByWard.length === 0 ? (
        <p className="text-sm text-muted-foreground">No beds configured yet.</p>
      ) : (
        groupedByWard.map(([wardName, wardBeds]) => (
          <Card key={wardName} className="rounded-[14px] border-border-soft bg-surface">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg text-ink">
                  <BedDouble className="h-5 w-5 text-brand" aria-hidden="true" />
                  {wardName}
                </CardTitle>
                <CardDescription className="tabular-nums">
                  {wardBeds.length} beds · {wardBeds.filter((b) => b.isOccupied).length} occupied
                </CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busyWard === wardName}
                onClick={() => void handleRenameWard(wardName, wardBeds)}
              >
                {busyWard === wardName ? "Renaming..." : "Rename ward"}
              </Button>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {wardBeds.map((bed) => (
                <div key={bed.id} className="flex flex-col justify-between gap-3 rounded-[12px] border border-border-soft p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-lg font-bold text-ink">Bed {bed.label}</div>
                      {bed.maintenanceReason ? (
                        <p className="mt-1 flex items-center gap-1 text-xs text-amber-800">
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          {bed.maintenanceReason}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={bed.isOccupied ? "dispensed" : "neutral"}>
                        {bed.isOccupied ? "Occupied" : "Open"}
                      </Badge>
                      <Badge
                        variant={
                          bed.status === "active"
                            ? "given"
                            : bed.status === "maintenance"
                              ? "prescribed"
                              : "overdue"
                        }
                      >
                        {bed.status}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {bed.status !== "active" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyBedId === bed.id}
                        onClick={() => void handleSetStatus(bed, "active")}
                      >
                        Set active
                      </Button>
                    ) : null}
                    {bed.status !== "maintenance" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={bed.isOccupied || busyBedId === bed.id}
                        onClick={() => void handleSetStatus(bed, "maintenance")}
                      >
                        Maintenance
                      </Button>
                    ) : null}
                    {bed.status !== "inactive" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={bed.isOccupied || busyBedId === bed.id}
                        onClick={() => void handleSetStatus(bed, "inactive")}
                      >
                        Inactive
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
