import { timingSafeEqual } from "node:crypto";
import { z } from "zod";

function timingSafeMatch(raw: string | null, expectedToken: string): boolean {
  if (!raw || !expectedToken) return false;
  const provided = Buffer.from(raw.trim(), "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

export function verifyBearerToken(authHeader: string | null, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const trimmed = authHeader.trim();
  const match = /^Bearer\s+(.+)$/i.exec(trimmed);
  return timingSafeMatch(match?.[1] ?? trimmed, expectedToken);
}

export function verifyMcpRequestAuth(headers: Headers, expectedToken: string): boolean {
  if (!expectedToken) return false;
  return (
    verifyBearerToken(headers.get("authorization"), expectedToken) ||
    timingSafeMatch(headers.get("x-api-key"), expectedToken) ||
    timingSafeMatch(headers.get("api-key"), expectedToken)
  );
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<
      string,
      { type: string; description: string; minimum?: number; maximum?: number }
    >;
    additionalProperties: false;
  };
}

/**
 * Strictly read-only, aggregate, zero-PII tools exposed to Sarvam hosted Cowork via MCP.
 * Never exposes patient names, UHID, diagnoses, clinical notes, or write mutations.
 */
export const COWORK_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "get_bed_occupancy",
    description:
      "Return aggregate ward bed counts (active, occupied, maintenance, occupancy %) with zero patient PII.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analytics window in days (1-90). Defaults to 7.",
          minimum: 1,
          maximum: 90,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_medication_loop_summary",
    description:
      "Return aggregate medication order counts by status, overdue doses (>30m), held rate %, and dispense turnaround.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analytics window in days (1-90). Defaults to 7.",
          minimum: 1,
          maximum: 90,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_safety_gate_summary",
    description:
      "Return aggregate family instruction safety-gate pass/block counts and approved guides by language locale.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analytics window in days (1-90). Defaults to 7.",
          minimum: 1,
          maximum: 90,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_sarvam_ai_telemetry",
    description:
      "Return aggregate Sarvam AI API call counts, error rate, cache hits, and average latency grouped by model.",
    inputSchema: {
      type: "object",
      properties: {
        days: {
          type: "integer",
          description: "Analytics window in days (1-90). Defaults to 7.",
          minimum: 1,
          maximum: 90,
        },
      },
      additionalProperties: false,
    },
  },
] as const;

export const mcpRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(80),
  params: z.record(z.string(), z.unknown()).optional(),
});

export function clampWindowDays(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num)) return 7;
  return Math.min(Math.max(Math.trunc(num), 1), 90);
}
