import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type AiUsageStatus = "ok" | "error" | "fallback" | "timeout";

export interface AiUsageEventInput {
  model: string;
  feature: string;
  status: AiUsageStatus;
  latencyMs: number;
  httpStatus?: number | null;
  errorCode?: string | null;
  cached?: boolean;
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const rec = err as Record<string, unknown>;
  if (typeof rec.statusCode === "number") return rec.statusCode;
  if (typeof rec.status === "number") return rec.status;
  return null;
}

function extractRedactedCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const rec = err as Record<string, unknown>;
  if (typeof rec.code === "string") return rec.code.slice(0, 40);
  if (typeof rec.name === "string") return rec.name.slice(0, 40);
  return null;
}

// Fire-and-forget server-side telemetry insert. Never throws and never logs prompts/PII/audio.
export async function recordAiUsageEvent(input: AiUsageEventInput): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("ai_usage_events").insert({
      provider: "sarvam",
      model: input.model.slice(0, 64),
      feature: input.feature.slice(0, 64),
      status: input.status,
      latency_ms: Math.max(0, Math.round(input.latencyMs)),
      http_status: input.httpStatus ?? null,
      error_code: input.errorCode ? input.errorCode.slice(0, 40) : null,
      cached: Boolean(input.cached),
    });
    if (error) {
      console.warn("[ai_usage_events] insert failed:", error.message);
    }
  } catch (err) {
    console.warn("[ai_usage_events] skipped:", err instanceof Error ? err.name : "unknown");
  }
}

export async function withAiTelemetry<T>(
  model: string,
  feature: string,
  fn: () => Promise<T>,
): Promise<T> {
  const started = Date.now();
  try {
    const result = await fn();
    void recordAiUsageEvent({
      model,
      feature,
      status: "ok",
      latencyMs: Date.now() - started,
    });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    const isTimeout = /timeout|abort/i.test(message);
    void recordAiUsageEvent({
      model,
      feature,
      status: isTimeout ? "timeout" : "error",
      latencyMs: Date.now() - started,
      httpStatus: extractHttpStatus(err),
      errorCode: extractRedactedCode(err),
    });
    throw err;
  }
}
