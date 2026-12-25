import assert from "node:assert/strict";
import test from "node:test";
import {
  computeLinkExpiryIso,
  detectDangerWords,
  generateBedsideToken,
  hashBedsideToken,
  isBedsideLinkActive,
  replyQuestionSchema,
  resolveTriageLine,
  splitApprovedLines,
} from "../lib/bedside";

test("generateBedsideToken creates high-entropy tokens with deterministic SHA-256 hash", () => {
  const t1 = generateBedsideToken();
  const t2 = generateBedsideToken();
  assert.notEqual(t1, t2);
  assert.ok(t1.length >= 40);
  assert.equal(hashBedsideToken(t1).length, 64);
  assert.equal(hashBedsideToken(t1), hashBedsideToken(t1));
});

test("computeLinkExpiryIso adds longest course days plus 1 day", () => {
  const now = Date.parse("2026-12-25T00:00:00.000Z");
  const expiry = computeLinkExpiryIso([3, 5, 2], now);
  assert.equal(expiry, "2026-12-31T00:00:00.000Z");
});

test("isBedsideLinkActive rejects revoked and expired links", () => {
  const now = Date.parse("2026-12-25T12:00:00.000Z");
  assert.equal(
    isBedsideLinkActive({ expires_at: "2026-12-26T12:00:00.000Z", revoked_at: null }, now),
    true,
  );
  assert.equal(
    isBedsideLinkActive({ expires_at: "2026-12-24T12:00:00.000Z", revoked_at: null }, now),
    false,
  );
  assert.equal(
    isBedsideLinkActive(
      { expires_at: "2026-12-26T12:00:00.000Z", revoked_at: "2026-12-25T10:00:00.000Z" },
      now,
    ),
    false,
  );
});

test("detectDangerWords flags emergency phrases immediately", () => {
  assert.ok(detectDangerWords("Patient has chest pain and trouble breathing").includes("chest pain"));
  assert.ok(detectDangerWords("He is unconscious after medicine").includes("unconscious"));
  assert.ok(detectDangerWords("Swelling of face started").includes("swelling of face"));
  assert.ok(detectDangerWords("She fainted in the ward").includes("fainted"));
  assert.ok(detectDangerWords("There is face swelling").includes("face swelling"));
  assert.ok(detectDangerWords("Heavy bleeding from nose").includes("heavy bleeding"));
  assert.ok(detectDangerWords("Patient had a seizure").includes("seizure"));
  assert.deepEqual(detectDangerWords("Can we give water after tablet?"), []);
});

test("resolveTriageLine returns only stored approved lines, never out-of-range or escalated", () => {
  const lines = splitApprovedLines(
    "Give Paracetamol 500 mg after food at 08:00, 20:00 for 5 days.\nDrink plenty of warm water.",
  );
  assert.equal(
    resolveTriageLine(lines, { action: "answer", line_index: 1, urgent: false }),
    "Drink plenty of warm water.",
  );
  assert.equal(
    resolveTriageLine(lines, { action: "answer", line_index: 99, urgent: false }),
    null,
  );
  assert.equal(
    resolveTriageLine(lines, { action: "escalate", line_index: 0, urgent: false }),
    null,
  );
});

test("replyQuestionSchema rejects blank nurse reply", () => {
  assert.equal(replyQuestionSchema.safeParse({ replyEn: "  " }).success, false);
  assert.equal(
    replyQuestionSchema.safeParse({ replyEn: "Please wait, nurse is coming." }).success,
    true,
  );
});

test("replyQuestionSchema accepts an optional preview flag and rejects non-boolean values", () => {
  const preview = replyQuestionSchema.safeParse({
    replyEn: "Please wait, nurse is coming.",
    preview: true,
  });
  assert.equal(preview.success, true);
  if (preview.success) {
    assert.equal(preview.data.preview, true);
  }
  assert.equal(
    replyQuestionSchema.safeParse({ replyEn: "Please wait.", preview: "yes" }).success,
    false,
  );
});
