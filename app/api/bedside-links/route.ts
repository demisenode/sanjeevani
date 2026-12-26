import { NextResponse } from "next/server";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import {
  computeLinkExpiryIso,
  createBedsideLinkSchema,
  generateBedsideToken,
  hashBedsideToken,
} from "@/lib/bedside";
import { getPublicEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor"],
    "Only doctors can generate bedside QR links.",
  );
  if (auth.error) return auth.error;

  const parsed = await parseJsonBody(request, createBedsideLinkSchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();

  const { data: admission, error: admissionError } = await supabase
    .from("admissions")
    .select("id, status, clinically_cleared_at, discharge_ready_at")
    .eq("id", parsed.data.admissionId)
    .single();

  if (admissionError || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }
  if (admission.status !== "admitted") {
    return NextResponse.json(
      { error: "Bedside QR links can only be created for admitted patients." },
      { status: 409 },
    );
  }
  if (!admission.clinically_cleared_at) {
    return NextResponse.json(
      { error: "Clinical clearance is required before creating a bedside QR link." },
      { status: 409 },
    );
  }
  if (admission.discharge_ready_at) {
    return NextResponse.json(
      { error: "Admission is ready for discharge. Withdraw discharge readiness first." },
      { status: 409 },
    );
  }

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("days")
    .eq("admission_id", parsed.data.admissionId)
    .in("status", ["prescribed", "dispensed"]);

  const token = generateBedsideToken();
  const tokenHash = hashBedsideToken(token);
  const expiresAt = computeLinkExpiryIso((activeOrders ?? []).map((o) => o.days));

  const admin = createSupabaseAdminClient();
  // Revoke any previously active links for this patient so only the newest QR is valid.
  await admin
    .from("bedside_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("admission_id", parsed.data.admissionId)
    .is("revoked_at", null);

  const { error: insertError } = await admin.from("bedside_links").insert({
    token_hash: tokenHash,
    admission_id: parsed.data.admissionId,
    expires_at: expiresAt,
  });

  if (insertError) {
    console.error("[api/bedside-links] insert failed:", insertError);
    return NextResponse.json(
      { error: "Failed to create bedside link." },
      { status: 500 },
    );
  }

  const env = getPublicEnv();
  const url = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/b/${token}`;

  return NextResponse.json({ url, expiresAt }, { status: 201 });
}
