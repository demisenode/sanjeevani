import { NextResponse } from "next/server";
import type { AdminAnalyticsPayload } from "@/lib/admin";
import {
  COWORK_MCP_TOOLS,
  clampWindowDays,
  mcpRequestSchema,
  verifyMcpRequestAuth,
} from "@/lib/sarvam/cowork-mcp";
import { recordAiUsageEvent } from "@/lib/sarvam/telemetry";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const NO_STORE = { "Cache-Control": "no-store" } as const;
const PROTOCOL_VERSION = "2024-11-05";

function rpcOk(id: string | number | null | undefined, result: unknown) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, result },
    { status: 200, headers: NO_STORE },
  );
}

function rpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  status = 200,
) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status, headers: NO_STORE },
  );
}

async function fetchAggregateAnalytics(days: number): Promise<AdminAnalyticsPayload> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("admin_get_analytics", { p_days: days });
  if (error || !data) {
    throw new Error(error?.message ?? "Could not load aggregate analytics.");
  }
  return data as AdminAnalyticsPayload;
}

export async function POST(request: Request) {
  const expectedToken = process.env.COWORK_MCP_TOKEN?.trim();
  if (!expectedToken) {
    return NextResponse.json(
      { error: "CoWork MCP token is not configured." },
      { status: 503, headers: NO_STORE },
    );
  }

  if (!verifyMcpRequestAuth(request.headers, expectedToken)) {
    return NextResponse.json(
      { error: "Unauthorized MCP request." },
      { status: 401, headers: NO_STORE },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return rpcError(null, -32700, "Parse error: invalid JSON.", 400);
  }

  const parsed = mcpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return rpcError(null, -32600, "Invalid JSON-RPC 2.0 request.", 400);
  }

  const { id, method, params } = parsed.data;

  if (method === "initialize") {
    return rpcOk(id, {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { tools: {} },
      serverInfo: {
        name: "sanjeevani-cowork-mcp",
        version: "1.0.0",
      },
    });
  }

  if (method === "notifications/initialized") {
    return new Response(null, { status: 202, headers: NO_STORE });
  }

  if (method === "ping") {
    return rpcOk(id, {});
  }

  if (method === "tools/list") {
    return rpcOk(id, { tools: COWORK_MCP_TOOLS });
  }

  if (method === "tools/call") {
    const toolName = typeof params?.name === "string" ? params.name : "";
    const args = (params?.arguments ?? {}) as Record<string, unknown>;
    const days = clampWindowDays(args.days);
    const started = Date.now();

    try {
      let payload: unknown;
      if (toolName === "get_bed_occupancy") {
        const analytics = await fetchAggregateAnalytics(days);
        payload = { window_days: days, ...analytics.operations };
      } else if (toolName === "get_medication_loop_summary") {
        const analytics = await fetchAggregateAnalytics(days);
        payload = { window_days: days, ...analytics.medication_loop };
      } else if (toolName === "get_safety_gate_summary") {
        const analytics = await fetchAggregateAnalytics(days);
        payload = { window_days: days, ...analytics.safety_multilingual };
      } else if (toolName === "get_sarvam_ai_telemetry") {
        const analytics = await fetchAggregateAnalytics(days);
        payload = { window_days: days, ...analytics.sarvam_ai };
      } else {
        return rpcError(id, -32602, `Unknown tool: ${toolName}`);
      }

      void recordAiUsageEvent({
        model: "cowork-mcp",
        feature: `mcp:${toolName}`.slice(0, 64),
        status: "ok",
        latencyMs: Date.now() - started,
      });

      return rpcOk(id, {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        isError: false,
      });
    } catch (err) {
      void recordAiUsageEvent({
        model: "cowork-mcp",
        feature: `mcp:${toolName || "unknown"}`.slice(0, 64),
        status: "error",
        latencyMs: Date.now() - started,
        errorCode: err instanceof Error ? err.name : "mcp_error",
      });
      return rpcOk(id, {
        content: [{ type: "text", text: "Could not read aggregate hospital metrics." }],
        isError: true,
      });
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`);
}
