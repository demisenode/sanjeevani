import { NextResponse } from "next/server";
import {
  parseJsonBody,
  requireActiveClinicalAdmission,
  requireStaffRole,
  safeRpcErrorResponse,
} from "@/lib/api";
import {
  computeLinkExpiryIso,
  createBedsideLinkSchema,
  generateBedsideToken,
  hashBedsideToken,
} from "@/lib/bedside";
import { getPublicEnv } from "@/lib/env";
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
  const gate = await requireActiveClinicalAdmission(
    supabase,
    parsed.data.admissionId,
    "Bedside QR links",
  );
  if (gate.error) return gate.error;

  const { data: activeOrders } = await supabase
    .from("medication_orders")
    .select("days")
    .eq("admission_id", parsed.data.admissionId)
    .in("status", ["prescribed", "dispensed"]);

  const token = generateBedsideToken();
  const tokenHash = hashBedsideToken(token);
  const expiresAt = computeLinkExpiryIso((activeOrders ?? []).map((o) => o.days));

  const { error: rpcError } = await supabase.rpc("create_bedside_link", {
    p_admission: parsed.data.admissionId,
    p_token_hash: tokenHash,
    p_expires_at: expiresAt,
  });

  if (rpcError) {
    return safeRpcErrorResponse(
      rpcError,
      "Failed to create bedside link.",
      "api/bedside-links",
    );
  }

  const env = getPublicEnv();
  const url = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/b/${token}`;

  return NextResponse.json({ url, expiresAt }, { status: 201 });
}
