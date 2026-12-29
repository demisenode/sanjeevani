import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COWORK_MCP_TOOLS,
  clampWindowDays,
  mcpRequestSchema,
  verifyBearerToken,
  verifyMcpRequestAuth,
} from "@/lib/sarvam/cowork-mcp";

describe("Hosted Cowork MCP connector", () => {
  it("verifies bearer tokens and API key headers strictly", () => {
    assert.equal(verifyBearerToken("Bearer secret-tok", "secret-tok"), true);
    assert.equal(verifyBearerToken("secret-tok", "secret-tok"), true);
    assert.equal(verifyBearerToken("Bearer wrong-tok", "secret-tok"), false);
    assert.equal(verifyBearerToken("Basic secret-tok", "secret-tok"), false);
    assert.equal(verifyBearerToken(null, "secret-tok"), false);
    assert.equal(
      verifyMcpRequestAuth(new Headers({ "x-api-key": "secret-tok" }), "secret-tok"),
      true,
    );
    assert.equal(
      verifyMcpRequestAuth(new Headers({ "api-key": "secret-tok" }), "secret-tok"),
      true,
    );
    assert.equal(
      verifyMcpRequestAuth(new Headers({ "x-api-key": "wrong" }), "secret-tok"),
      false,
    );
  });

  it("exposes 4 read-only aggregate zero-PII tools", () => {
    assert.equal(COWORK_MCP_TOOLS.length, 4);
    assert.deepEqual(
      COWORK_MCP_TOOLS.map((t) => t.name),
      [
        "get_bed_occupancy",
        "get_medication_loop_summary",
        "get_safety_gate_summary",
        "get_sarvam_ai_telemetry",
      ],
    );
  });

  it("clamps window days and validates JSON-RPC 2.0 envelope", () => {
    assert.equal(clampWindowDays(0), 1);
    assert.equal(clampWindowDays(999), 90);
    assert.equal(clampWindowDays("bad"), 7);
    assert.equal(clampWindowDays(14), 14);
    assert.equal(
      mcpRequestSchema.safeParse({ jsonrpc: "2.0", id: 1, method: "tools/list" }).success,
      true,
    );
    assert.equal(
      mcpRequestSchema.safeParse({ jsonrpc: "1.0", id: 1, method: "tools/list" }).success,
      false,
    );
  });
});
