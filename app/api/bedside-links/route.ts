import { NextResponse } from "next/server";
import {
  computeLinkExpiryIso,
  createBedsideLinkSchema,
  generateBedsideToken,
  hashBedsideToken,
} from "@/lib/bedside";
import { getPublicEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient, getStaffSession } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const session = await getStaffSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  if (session.role !== "doctor") {
    return NextResponse.json(
      { error: "Only doctors can generate bedside QR links." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createBedsideLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid patient ID." },
      { status: 400 },
    );
  }

  const supabase = await createSupabaseServerClient();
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
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const env = getPublicEnv();
  const url = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/b/${token}`;

  return NextResponse.json({ url, expiresAt }, { status: 201 });
}
