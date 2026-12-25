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

  const { data: patient, error: patientError } = await supabase
    .from("patients")
    .select("id, status")
    .eq("id", parsed.data.patientId)
    .single();

  if (patientError || !patient) {
    return NextResponse.json({ error: "Patient not found." }, { status: 404 });
  }
  if (patient.status !== "admitted") {
    return NextResponse.json(
      { error: "Bedside QR links can only be created for admitted patients." },
      { status: 409 },
    );
  }

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("days")
    .eq("patient_id", parsed.data.patientId)
    .in("status", ["prescribed", "dispensed"]);

  const token = generateBedsideToken();
  const tokenHash = hashBedsideToken(token);
  const expiresAt = computeLinkExpiryIso((activeOrders ?? []).map((o) => o.days));

  const admin = createSupabaseAdminClient();
  // Revoke any previously active links for this patient so only the newest QR is valid.
  await admin
    .from("bedside_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("patient_id", parsed.data.patientId)
    .is("revoked_at", null);

  const { error: insertError } = await admin.from("bedside_links").insert({
    token_hash: tokenHash,
    patient_id: parsed.data.patientId,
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
