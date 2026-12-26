import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { SUPPORTED_LANGUAGES } from "./constants";

export const RATE_LIMIT_PER_HOUR = 10;

export const createBedsideLinkSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
});

export const revokeBedsideLinkSchema = z.object({
  admissionId: z.uuid("Invalid admission ID."),
});

export const replyQuestionSchema = z.object({
  replyEn: z
    .string()
    .trim()
    .min(1, "Reply text is required.")
    .max(1000, "Reply is too long."),
  /** When true, return the translation and back-translation without sending or saving. */
  preview: z.boolean().optional(),
});

export const triageDecisionSchema = z.object({
  action: z.enum(["answer", "escalate"]),
  line_index: z.number().int().nullable(),
  urgent: z.boolean(),
});

export type TriageDecision = z.infer<typeof triageDecisionSchema>;

export const TRIAGE_JSON_SCHEMA = {
  name: "triage_decision",
  strict: true,
  schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["answer", "escalate"] },
      line_index: { type: ["integer", "null"] },
      urgent: { type: "boolean" },
    },
    required: ["action", "line_index", "urgent"],
    additionalProperties: false,
  },
} as const;

export const TRIAGE_SYSTEM_PROMPT = `You are a hospital bedside question router.
Rules:
- You may ONLY answer by choosing an exact line_index (0-based integer) from the approved instruction lines provided.
- Never answer symptoms, dose changes, missed doses, other medicines, allergies, side effects, or anything doubtful — set action="escalate" and line_index=null.
- Set urgent=true for any symptom suggesting danger (breathing difficulty, chest pain, fainting, bleeding, swelling, seizure, worsening condition).`;

export const DANGER_PHRASES = [
  "breathing",
  "breathless",
  "can't breathe",
  "cannot breathe",
  "chest pain",
  "unconscious",
  "fainted",
  "seizure",
  "heavy bleeding",
  "bleeding heavily",
  "swelling of face",
  "face swelling",
  "shortness of breath",
] as const;

export function generateBedsideToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashBedsideToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Link expires at the end of the longest active medication course, plus 1 day.
 */
export function computeLinkExpiryIso(
  activeCourseDays: number[],
  nowMs: number = Date.now(),
): string {
  const longest = activeCourseDays.length > 0 ? Math.max(...activeCourseDays) : 1;
  const clampedDays = Math.max(1, Math.min(90, longest));
  const totalDays = clampedDays + 1;
  return new Date(nowMs + totalDays * 24 * 60 * 60 * 1000).toISOString();
}

export function isBedsideLinkActive(
  link: { expires_at: string; revoked_at: string | null },
  nowMs: number = Date.now(),
): boolean {
  if (link.revoked_at !== null) return false;
  const expiresMs = Date.parse(link.expires_at);
  if (Number.isNaN(expiresMs)) return false;
  return expiresMs > nowMs;
}

export function detectDangerWords(text: string): string[] {
  const lowered = text.toLowerCase();
  const matched: string[] = [];
  for (const phrase of DANGER_PHRASES) {
    if (lowered.includes(phrase)) {
      matched.push(phrase);
    }
  }
  return Array.from(new Set(matched));
}

export function splitApprovedLines(scriptText: string): string[] {
  return scriptText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Returns ONLY the stored approved line at decision.line_index.
 * Never returns model-written text.
 */
export function resolveTriageLine(
  scriptLines: string[],
  decision: TriageDecision,
): string | null {
  if (decision.action !== "answer") return null;
  if (decision.line_index === null) return null;
  if (decision.line_index < 0 || decision.line_index >= scriptLines.length) return null;
  return scriptLines[decision.line_index] ?? null;
}

export const familyAskLanguageSchema = z.enum(SUPPORTED_LANGUAGES).optional();

export type ActiveBedsideLinkResult =
  | {
      ok: true;
      tokenHash: string;
      link: {
        token_hash: string;
        admission_id: string;
        expires_at: string;
        revoked_at: string | null;
      };
      admission: {
        id: string;
        status: string;
        bed_label: string;
      };
    }
  | {
      ok: false;
      status: 403 | 404;
      error: string;
    };

export async function resolveActiveBedsideLink(
  admin: SupabaseClient,
  token: string,
): Promise<ActiveBedsideLinkResult> {
  if (!token || token.length < 16) {
    return { ok: false, status: 404, error: "Invalid bedside link." };
  }

  const tokenHash = hashBedsideToken(token);
  // Strictly select bed label + status only — never diagnosis, full name, or UHID.
  const { data, error } = await admin
    .from("bedside_links")
    .select(
      "token_hash, admission_id, expires_at, revoked_at, admissions!inner(id, status, ward_beds!inner(label))",
    )
    .eq("token_hash", tokenHash)
    .maybeSingle();

  const admission = data
    ? Array.isArray(data.admissions)
      ? data.admissions[0]
      : data.admissions
    : null;
  const bed = admission
    ? Array.isArray(admission.ward_beds)
      ? admission.ward_beds[0]
      : admission.ward_beds
    : null;

  if (
    error ||
    !data ||
    !isBedsideLinkActive(data) ||
    !admission ||
    admission.status !== "admitted" ||
    !bed
  ) {
    return {
      ok: false,
      status: 403,
      error: "This bedside link has expired or been revoked.",
    };
  }

  return {
    ok: true,
    tokenHash,
    link: {
      token_hash: data.token_hash,
      admission_id: data.admission_id,
      expires_at: data.expires_at,
      revoked_at: data.revoked_at,
    },
    admission: {
      id: admission.id,
      status: admission.status,
      bed_label: bed.label,
    },
  };
}
