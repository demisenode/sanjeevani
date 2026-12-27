import { z } from "zod";
import { USER_ROLES, type UserRole } from "@/lib/constants";

export const STAFF_CODE_REGEX = /^SJ-(DOC|NUR|DSP|REC|ADM)-[0-9]{3,}$/;

export const createStaffSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters.").max(100),
  role: z.enum(USER_ROLES),
  staffCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(STAFF_CODE_REGEX, "Staff ID must match SJ-(DOC|NUR|DSP|REC|ADM)-001."),
  department: z.string().trim().max(80).optional(),
});

export const updateStaffSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  staffCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(STAFF_CODE_REGEX, "Staff ID must match SJ-(DOC|NUR|DSP|REC|ADM)-001.")
    .optional(),
  department: z.string().trim().max(80).nullable().optional(),
});

export const staffStatusSchema = z.object({
  active: z.boolean(),
  reason: z.string().trim().min(3, "Reason must be at least 3 characters.").max(240),
});

export const resetStaffPasswordSchema = z.object({
  reason: z.string().trim().min(3, "Reason must be at least 3 characters.").max(240),
});

export const completePasswordResetSchema = z.object({
  password: z.string().min(10, "Password must be at least 10 characters.").max(128),
});

export const createBedSchema = z.object({
  label: z.string().trim().min(1, "Bed label is required.").max(32),
  ward: z.string().trim().min(1, "Ward name is required.").max(80),
});

export const BED_STATUSES = ["active", "maintenance", "inactive"] as const;
export type BedStatus = (typeof BED_STATUSES)[number];

export const updateBedSchema = z.object({
  label: z.string().trim().min(1).max(32).optional(),
  ward: z.string().trim().min(1).max(80).optional(),
  status: z.enum(BED_STATUSES).optional(),
  maintenanceReason: z.string().trim().max(200).nullable().optional(),
});

export const revokeBedsideLinkSchema = z.object({
  tokenHash: z.string().trim().min(16, "Invalid link token hash.").max(128),
  reason: z.string().trim().min(3, "Reason must be at least 3 characters.").max(240),
});

export interface AdminStaffRow {
  id: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  staffCode: string | null;
  department: string | null;
  isActive: boolean;
  mustResetPassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminBedRow {
  id: string;
  label: string;
  ward: string;
  status: BedStatus;
  active: boolean;
  maintenanceReason: string | null;
  isOccupied: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditRow {
  id: string;
  source: "admin" | "reception";
  actorId: string;
  actorName: string | null;
  actorRole: UserRole | null;
  actorStaffCode: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminBedsideLinkRow {
  tokenHash: string;
  bedLabel: string;
  ward: string;
  expiresAt: string;
  createdAt: string;
}

export interface AdminAnalyticsPayload {
  window_days: number;
  generated_at: string;
  operations: {
    total_beds: number;
    active_beds: number;
    maintenance_beds: number;
    inactive_beds: number;
    occupied_beds: number;
    occupancy_pct: number;
    admissions_today: number;
    discharges_today: number;
    admissions_window: number;
    discharges_window: number;
    cancelled_window: number;
    avg_length_of_stay_hours: number;
  };
  medication_loop: {
    orders_by_status: Record<string, number>;
    avg_dispense_turnaround_min: number;
    overdue_doses_gt30m: number;
    dose_counts_window: Record<string, number>;
    held_rate_pct: number;
    missed_rate_pct: number;
  };
  safety_multilingual: {
    guides_passed_count: number;
    guides_blocked_count: number;
    safety_pass_rate_pct: number;
    approved_guides_by_locale: Record<string, number>;
    active_bedside_links: number;
    questions_answered_window: number;
    questions_closed_window: number;
    questions_urgent_open: number;
  };
  reception_documents: {
    queries_by_status: Record<string, number>;
    docs_pending_verification: number;
    docs_verified_window: number;
    docs_rejected_window: number;
    top_rejection_reasons: Array<{ reason: string; count: number }>;
  };
  sarvam_ai: {
    tracked: boolean;
    reason?: string;
    total_calls?: number;
    error_count?: number;
    fallback_count?: number;
    cache_hits?: number;
    error_rate_pct?: number;
    avg_latency_ms?: number;
    by_model?: Array<{
      model: string;
      calls: number;
      errors: number;
      cache_hits: number;
      avg_latency_ms: number;
    }>;
  };
}

export async function readJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
