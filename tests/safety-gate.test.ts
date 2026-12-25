import assert from "node:assert/strict";
import test from "node:test";
import {
  canFamilyViewInstruction,
  canPublishInstruction,
  chunkTextForMayura,
  findNegations,
  normalizeNativeDigits,
  normalizeNumberWords,
  runSafetyGate,
  tamperFirstNumber,
} from "../lib/safety-gate";

test("runSafetyGate passes when numbers and drug names match exactly", () => {
  const result = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg by mouth after food at 08:00, 20:00 for 5 days.",
    backTranslation: "Give Paracetamol 500 mg after food at 8:00 and 20:00 for 5 days.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.missingNumbers, []);
  assert.deepEqual(result.extraNumbers, []);
  assert.deepEqual(result.missingDrugs, []);
});

test("runSafetyGate blocks when a number is changed", () => {
  const source = "Give Paracetamol 500 mg after food at 08:00, 20:00 for 5 days.";
  const tampered = tamperFirstNumber(source);
  const result = runSafetyGate({
    sourceEn: source,
    backTranslation: tampered,
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.missingNumbers, ["500"]);
  assert.deepEqual(result.extraNumbers, ["510"]);
});

test("runSafetyGate blocks when a drug name is missing from back-translation", () => {
  const result = runSafetyGate({
    sourceEn: "Give Amoxicillin 250 mg after food at 08:00 for 5 days.",
    backTranslation: "Give medicine 250 mg after food at 08:00 for 5 days.",
    drugNames: ["Amoxicillin"],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.missingDrugs, ["Amoxicillin"]);
});

test("native digits and number words normalize accurately", () => {
  assert.equal(normalizeNativeDigits("५०० mg, ௦௮:௦௦, ৫ दिन"), "500 mg, 08:00, 5 दिन");
  assert.equal(
    normalizeNumberWords("Give five hundred mg for five days"),
    "give 500 mg for 5 days",
  );

  const result = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg for 5 days.",
    backTranslation: "Give Paracetamol five hundred mg for ५ days.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, true);
});

test("findNegations highlights do not advice for doctor review", () => {
  const result = runSafetyGate({
    sourceEn: "Give warm water. Do not skip doses. Avoid cold drinks. Never stop early.",
    backTranslation: "Give warm water. Do not skip doses. Avoid cold drinks. Never stop early.",
    drugNames: [],
  });
  assert.equal(result.ok, true);
  assert.ok(result.negationsInSource.includes("do not"));
  assert.ok(result.negationsInSource.includes("avoid"));
  assert.ok(result.negationsInSource.includes("never"));
  assert.ok(result.negationsInSource.includes("stop"));
  assert.deepEqual(findNegations("No fever today."), ["no"]);
});

test("chunkTextForMayura keeps chunks <= 1000 characters without dropping text", () => {
  const line = "Give Paracetamol 500 mg after food at 08:00 and 20:00 for 5 days.";
  const longScript = Array.from({ length: 25 }, () => line).join("\n");
  const chunks = chunkTextForMayura(longScript, 1000);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 1000);
  }
  assert.equal(chunks.join("\n"), longScript);
});

test("publish gate refuses failed checks or order changed after draft", () => {
  assert.equal(
    canPublishInstruction({
      checksOk: false,
      status: "draft",
      ordersChangedAfterDraft: false,
    }).allowed,
    false,
  );
  assert.equal(
    canPublishInstruction({
      checksOk: true,
      status: "draft",
      ordersChangedAfterDraft: true,
    }).allowed,
    false,
  );
  assert.equal(
    canPublishInstruction({
      checksOk: true,
      status: "stale",
      ordersChangedAfterDraft: false,
    }).allowed,
    false,
  );
  assert.equal(
    canPublishInstruction({
      checksOk: true,
      status: "draft",
      ordersChangedAfterDraft: false,
    }).allowed,
    true,
  );
});

test("family view gate blocks unapproved, stale, or unchecked instructions", () => {
  assert.equal(
    canFamilyViewInstruction({ status: "draft", approvedBy: null, checksOk: true }),
    false,
  );
  assert.equal(
    canFamilyViewInstruction({ status: "stale", approvedBy: "doc-1", checksOk: true }),
    false,
  );
  assert.equal(
    canFamilyViewInstruction({ status: "approved", approvedBy: "doc-1", checksOk: false }),
    false,
  );
  assert.equal(
    canFamilyViewInstruction({ status: "approved", approvedBy: null, checksOk: true }),
    false,
  );
  assert.equal(
    canFamilyViewInstruction({ status: "approved", approvedBy: "doc-1", checksOk: true }),
    true,
  );
});
