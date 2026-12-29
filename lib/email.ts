import "server-only";

import { Resend } from "resend";

export interface SendBedsideEmailInput {
  to: string;
  bedNumber: string;
  bedsideUrl: string;
  expiresAtIso?: string | null;
}

export interface SendEmailResult {
  id: string;
}

function getResendClient(): Resend {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured.");
  }
  return new Resend(apiKey);
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/**
 * Sends a bedside care guide link email to a family member.
 * Safety invariant: never includes diagnosis, full patient name, or UHID.
 */
export async function sendBedsideLinkEmail(
  input: SendBedsideEmailInput,
): Promise<SendEmailResult> {
  const resend = getResendClient();
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() || "Sanjeevani <sanjeevani@madratprana.in>";

  const expiryLine = input.expiresAtIso
    ? `<p style="color:#52525b;font-size:14px;">Link valid until: ${escapeHtml(input.expiresAtIso)}</p>`
    : "";

  const { data, error } = await resend.emails.send({
    from,
    to: [input.to],
    subject: `Bed ${input.bedNumber} — Care Guide Link (Sanjeevani)`,
    html: [
      `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;">`,
      `<h2 style="margin:0 0 12px;">Bedside Care Guide · Bed ${escapeHtml(input.bedNumber)}</h2>`,
      `<p style="color:#27272a;font-size:15px;line-height:1.5;">`,
      `Your care team has shared a doctor-approved bedside care guide link for Bed ${escapeHtml(input.bedNumber)}.`,
      ` You can listen to approved instructions and ask a question for the nurse.`,
      `</p>`,
      `<p style="margin:20px 0;">`,
      `<a href="${escapeHtml(input.bedsideUrl)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;">`,
      `Open Bedside Care Guide`,
      `</a>`,
      `</p>`,
      expiryLine,
      `<p style="color:#71717a;font-size:12px;margin-top:24px;">`,
      `Prototype, not for clinical use. This email intentionally omits diagnosis, full name, and UHID.`,
      `</p>`,
      `</div>`,
    ].join(""),
  });

  if (error || !data?.id) {
    throw new Error(error?.message ?? "Email send failed.");
  }

  return { id: data.id };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
