import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";

// Stub Next.js "server-only" marker inside this Node unit test only so we never weaken lib/sarvam/client.ts.
const moduleLoader = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};
const originalLoad = moduleLoader._load;
moduleLoader._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, parent, isMain);
};

async function loadSarvamClient() {
  return import("../lib/sarvam/client");
}

test("isRetryableSarvamError retries 429, 502, 503, 504 and transient network errors", async () => {
  const { isRetryableSarvamError } = await loadSarvamClient();
  assert.equal(isRetryableSarvamError({ statusCode: 429 }), true);
  assert.equal(isRetryableSarvamError({ statusCode: 502 }), true);
  assert.equal(isRetryableSarvamError({ statusCode: 503 }), true);
  assert.equal(isRetryableSarvamError({ statusCode: 504 }), true);
  assert.equal(isRetryableSarvamError(new Error("HTTP 502 Bad Gateway")), true);
  assert.equal(isRetryableSarvamError(new Error("HTTP 504 Gateway Timeout")), true);
  assert.equal(isRetryableSarvamError(new TypeError("fetch failed")), true);
  assert.equal(isRetryableSarvamError(new Error("read ECONNRESET")), true);
  assert.equal(isRetryableSarvamError(new Error("connect ETIMEDOUT")), true);

  assert.equal(isRetryableSarvamError({ statusCode: 400 }), false);
  assert.equal(isRetryableSarvamError({ statusCode: 401 }), false);
  assert.equal(isRetryableSarvamError(new Error("Invalid API key")), false);
});

test("withSarvamRetry retries transient 502 and network failures then succeeds", async () => {
  const { withSarvamRetry } = await loadSarvamClient();
  let attempts = 0;
  const result = await withSarvamRetry(
    async () => {
      attempts += 1;
      if (attempts === 1) throw { statusCode: 502 };
      if (attempts === 2) throw new TypeError("fetch failed");
      return "ok";
    },
    [0, 0],
  );
  assert.equal(result, "ok");
  assert.equal(attempts, 3);
});
