import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireStaffRole } from "@/lib/api";
import { isEmailConfigured, sendBedsideLinkEmail } from "@/lib/email";
import { formatDateTimeIST } from "@/lib/orders";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const notifySchema = z.object({
  admissionId: z.string().uuid("Invalid admission ID."),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  bedsideUrl: z
    .string()
    .trim()
    .url("Valid bedside URL is required.")
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === "https:" || parsed.protocol === "http:") &&
          parsed.pathname.startsWith("/b/")
        );
      } catch {
        return false;
      }
    }, "URL must point to a bedside /b/ link."),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireStaffRole(
    ["doctor", "nurse", "admin"],
    "Only doctors, nurses, or admins can email a bedside link.",
  );
  if (auth.error) return auth.error;

  if (!isEmailConfigured()) {
    return NextResponse.json(
      { error: "Email sending is not configured (missing RESEND_API_KEY)." },
      { status: 503 },
    );
  }

  const parsed = await parseJsonBody(request, notifySchema);
  if (parsed.error) return parsed.error;

  const supabase = await createSupabaseServerClient();
  const { data: admission, error } = await supabase
    .from("admissions")
    .select("id, ward_beds!inner(label)")
    .eq("id", parsed.data.admissionId)
    .maybeSingle();

  if (error || !admission) {
    return NextResponse.json({ error: "Admission not found." }, { status: 404 });
  }

  const wardBed = admission.ward_beds as unknown as { label?: string } | { label?: string }[];
  const bedNumber = Array.isArray(wardBed) ? (wardBed[0]?.label ?? "—") : (wardBed?.label ?? "—");

  try {
    const sent = await sendBedsideLinkEmail({
      to: parsed.data.email,
      bedNumber,
      bedsideUrl: parsed.data.bedsideUrl,
      expiresAtIso: parsed.data.expiresAt ? `${formatDateTimeIST(parsed.data.expiresAt)} IST` : null,
    });
    return NextResponse.json({ ok: true, messageId: sent.id });
  } catch (err) {
    console.error("[bedside-links/notify] send failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not send email." },
      { status: 502 },
    );
  }
}
