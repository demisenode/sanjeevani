import Link from "next/link";
import { ArrowRight, BedDouble, FileText, MessageSquare, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ReceptionHomePage() {
  const supabase = await createSupabaseServerClient();
  const [
    { data: activeStays },
    { data: activeBeds },
    { data: openQueries },
    { data: readyDocumentVersions },
  ] = await Promise.all([
    supabase
      .from("admissions")
      .select("id, bed_id, discharge_ready_at, patients!inner(full_name), ward_beds!inner(label)")
      .eq("status", "admitted")
      .order("created_at"),
    supabase.from("ward_beds").select("id, label").eq("active", true),
    supabase.from("reception_queries").select("id").eq("status", "open"),
    supabase
      .from("patient_document_versions")
      .select("id")
      .eq("upload_status", "ready")
      .eq("verification_status", "pending"),
  ]);

  const admittedCount = activeStays?.length ?? 0;
  const occupiedBedIds = new Set((activeStays ?? []).map((stay) => stay.bed_id));
  const availableBeds = (activeBeds ?? []).filter((bed) => !occupiedBedIds.has(bed.id)).length;
  const dischargeReadyCount = (activeStays ?? []).filter(
    (stay) => stay.discharge_ready_at !== null,
  ).length;
  const openQueryCount = openQueries?.length ?? 0;
  const pendingDocCount = readyDocumentVersions?.length ?? 0;

  const stats = [
    {
      href: "/reception/patients",
      label: "Admitted stays",
      value: admittedCount,
      detail: `${availableBeds} active bed${availableBeds === 1 ? "" : "s"} available`,
      icon: BedDouble,
    },
    {
      href: "/reception/patients",
      label: "Ready for discharge",
      value: dischargeReadyCount,
      detail: "Doctor-cleared stays awaiting reception discharge",
      icon: ShieldCheck,
    },
    {
      href: "/reception/documents",
      label: "Documents awaiting verification",
      value: pendingDocCount,
      detail: "Ready files pending a presence/metadata check",
      icon: FileText,
    },
    {
      href: "/reception/queries",
      label: "Open front-desk queries",
      value: openQueryCount,
      detail: "Shared desk tickets across all receptionists",
      icon: MessageSquare,
    },
  ];

  return (
    <div className="space-y-5 pb-10">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-[-0.02em] text-ink">
          Front desk overview
        </h1>
        <p className="mt-1 text-base text-muted-foreground">
          Register and admit patients, manage documents, execute doctor-cleared discharges, and
          track front-desk queries. No clinical notes or medication orders are visible here.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/40">
                <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                  <div>
                    <CardDescription>{stat.label}</CardDescription>
                    <CardTitle className="mt-1 font-mono text-4xl tabular-nums">
                      {stat.value}
                    </CardTitle>
                  </div>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-brand">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <span>{stat.detail}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Admitted stays right now</CardTitle>
          <CardDescription>
            Bed, patient identity and stay flags only. Clinical details stay with doctor and nurse
            workspaces.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {admittedCount === 0 ? (
            <p className="text-sm text-muted-foreground">No admitted stays yet.</p>
          ) : (
            <ul className="space-y-2">
              {(activeStays ?? []).map((stay) => {
                const patient = Array.isArray(stay.patients)
                  ? stay.patients[0]
                  : stay.patients;
                const bed = Array.isArray(stay.ward_beds) ? stay.ward_beds[0] : stay.ward_beds;
                return (
                  <li
                    key={stay.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-border-soft bg-canvas px-4 py-3"
                  >
                    <span className="text-sm font-semibold text-ink">
                      Bed {bed?.label ?? "—"} · {patient?.full_name ?? "Patient"}
                    </span>
                    {stay.discharge_ready_at ? (
                      <span className="rounded-full bg-success-bg px-3 py-1 text-xs font-semibold text-success-ink">
                        Discharge-ready
                      </span>
                    ) : (
                      <span className="rounded-full bg-surface-alt px-3 py-1 text-xs font-semibold text-muted-foreground">
                        Admitted
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
