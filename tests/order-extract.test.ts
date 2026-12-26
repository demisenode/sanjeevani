import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_KEYTERMS,
  MAX_KEYTERMS,
  baseMimeType,
  buildKeyterms,
  expandFrequencyDefaults,
  extractRequestSchema,
  isAllowedAudioMime,
  normalizeExtractedOrder,
} from "../lib/sarvam/order-extract";

test("buildKeyterms puts patient drugs first, deduplicates case-insensitively, and caps at 50", () => {
  const result = buildKeyterms(["Pantoprazole", "Paracetamol", "pantoprazole", "  "]);
  assert.equal(result[0], "Pantoprazole");
  assert.equal(result[1], "Paracetamol");
  assert.ok(result.includes("amoxicillin"));
  assert.equal(
    result.filter((term) => term.toLowerCase() === "paracetamol").length,
    1,
  );
  assert.ok(result.length <= DEFAULT_KEYTERMS.length + 1);

  const manyDrugs = Array.from({ length: 60 }, (_, idx) => `Drug-${idx + 1}`);
  assert.equal(buildKeyterms(manyDrugs).length, MAX_KEYTERMS);
});

test("isAllowedAudioMime accepts webm with codecs and mp4/m4a, rejects non-audio", () => {
  assert.equal(isAllowedAudioMime("audio/webm;codecs=opus", "clip.webm"), true);
  assert.equal(isAllowedAudioMime("audio/mp4", "clip.mp4"), true);
  assert.equal(isAllowedAudioMime("audio/x-m4a", "clip.m4a"), true);
  assert.equal(isAllowedAudioMime("application/octet-stream", "note.m4a"), true);
  assert.equal(isAllowedAudioMime("text/plain", "note.txt"), false);
  assert.equal(isAllowedAudioMime("", "script.js"), false);
});

test("baseMimeType strips codec parameters Sarvam rejects", () => {
  assert.equal(baseMimeType("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(baseMimeType("audio/ogg; codecs=opus"), "audio/ogg");
  assert.equal(baseMimeType("audio/mp4"), "audio/mp4");
});

test("normalizeExtractedOrder sorts valid HH:MM times and moves invalid times/days to unclear", () => {
  const normalized = normalizeExtractedOrder({
    drug_name: "  Paracetamol  ",
    dose: " 500 mg ",
    route: null,
    times: ["20:00", "08:00", "morning", "08:00"],
    food: "after",
    days: 120,
    unclear: ["route not stated"],
  });

  assert.equal(normalized.drug_name, "Paracetamol");
  assert.equal(normalized.dose, "500 mg");
  assert.equal(normalized.route, null);
  assert.deepEqual(normalized.times, ["08:00", "20:00"]);
  assert.equal(normalized.days, null);
  assert.ok(normalized.unclear.some((u) => u.includes("morning")));
  assert.ok(normalized.unclear.some((u) => u.includes("120 days")));
  assert.ok(normalized.unclear.includes("route not stated"));
});

test("expandFrequencyDefaults fills code-table times only when model left times empty", () => {
  assert.deepEqual(expandFrequencyDefaults("Give twice a day after food", []), {
    times: ["08:00", "20:00"],
    appliedPreset: "BD",
  });
  assert.deepEqual(expandFrequencyDefaults("Amoxicillin TDS for 5 days", []), {
    times: ["08:00", "14:00", "20:00"],
    appliedPreset: "TDS",
  });
  assert.deepEqual(expandFrequencyDefaults("Pantoprazole OD before breakfast", []), {
    times: ["08:00"],
    appliedPreset: "OD",
  });
  assert.deepEqual(expandFrequencyDefaults("Twice a day", ["09:00", "21:00"]), {
    times: ["09:00", "21:00"],
    appliedPreset: null,
  });
  assert.deepEqual(expandFrequencyDefaults("Give paracetamol 500 mg", []), {
    times: [],
    appliedPreset: null,
  });
});

test("extractRequestSchema rejects blank transcript and invalid UUID", () => {
  assert.equal(
    extractRequestSchema.safeParse({
      admissionId: "not-a-uuid",
      transcript: "Paracetamol 500 mg",
    }).success,
    false,
  );
  assert.equal(
    extractRequestSchema.safeParse({
      admissionId: "11111111-1111-4111-8111-111111111111",
      transcript: "   ",
    }).success,
    false,
  );
  assert.equal(
    extractRequestSchema.safeParse({
      admissionId: "11111111-1111-4111-8111-111111111111",
      transcript: "Paracetamol 500 mg BD for 3 days",
    }).success,
    true,
  );
});
