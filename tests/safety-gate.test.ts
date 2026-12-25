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

test("runSafetyGate passes with day-period time labels preserving 24-hour times", () => {
  const result = runSafetyGate({
    sourceEn:
      "Give Paracetamol 500 mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.",
    backTranslation:
      "Give Paracetamol 500 mg orally, after meals, at 08:00 in the morning and 20:00 at night for 5 days.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.timeMismatches, []);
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

test("runSafetyGate blocks when a negation is dropped in back-translation", () => {
  const result = runSafetyGate({
    sourceEn: "Do not skip doses.",
    backTranslation: "Skip doses.",
    drugNames: [],
  });
  assert.equal(result.ok, false);
  assert.ok(result.missingNegations.includes("do not"));
});

test("findNegations catches extended negation words and contractions", () => {
  for (const word of [
    "cannot",
    "can't",
    "won't",
    "shouldn't",
    "mustn't",
    "doesn't",
    "isn't",
    "without",
  ]) {
    assert.ok(
      findNegations(`Patient ${word} take this.`).includes(word),
      `expected findNegations to detect "${word}"`,
    );
  }
});

test("runSafetyGate allows equivalent negation contraction in back-translation", () => {
  const result = runSafetyGate({
    sourceEn: "Do not skip doses.",
    backTranslation: "Don't skip doses.",
    drugNames: [],
  });
  assert.equal(result.ok, true);
});

test("runSafetyGate blocks drug-dose swap across lines", () => {
  const result = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg after food.\nGive Cetirizine 10 mg after food.",
    backTranslation: "Give Paracetamol 10 mg after food.\nGive Cetirizine 500 mg after food.",
    drugNames: ["Paracetamol", "Cetirizine"],
  });
  assert.equal(result.ok, false);
});

test("runSafetyGate blocks unit swaps", () => {
  const mgToG = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg after food.",
    backTranslation: "Give Paracetamol 500 g after food.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(mgToG.ok, false);

  const mlToMg = runSafetyGate({
    sourceEn: "Give Syrup 5 ml after food.",
    backTranslation: "Give Syrup 5 mg after food.",
    drugNames: ["Syrup"],
  });
  assert.equal(mlToMg.ok, false);
});

test("runSafetyGate blocks AM/PM drift against 24-hour confirmed times", () => {
  const result = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg at 08:00.",
    backTranslation: "Give Paracetamol 500 mg at 08:00 PM.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, false);
});

test("runSafetyGate accepts redundant PM/AM on consistent 24-hour times but blocks contradictions", () => {
  const consistent = runSafetyGate({
    sourceEn:
      "Give Paracetamol 500mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.\n" +
      "Give Benadryl 100ml by mouth after food at 08:00 in the morning, 14:00 in the afternoon, 20:00 at night for 5 days.\n" +
      "Give Citrazine 1 pill by mouth with or without food at 08:00 in the morning, 14:00 in the afternoon, 20:00 at night for 2 days.",
    backTranslation:
      "Paracetamol 500mg orally, after meals, at 08:00 AM and 20:00 PM for 5 days.\n" +
      "Benadryl 100ml orally, after meals, at 08:00 AM, 14:00 PM, and 20:00 PM for 5 days.\n" +
      "Citrazine 1 pill orally, with or without food, at 08:00 AM, 14:00 PM, and 20:00 PM for 2 days.",
    drugNames: ["Paracetamol", "Benadryl", "Citrazine"],
  });
  assert.equal(consistent.ok, true);
  assert.deepEqual(consistent.timeMismatches, []);

  const midnightConsistent = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg at 00:00.",
    backTranslation: "Give Paracetamol 500 mg at 00:00 AM.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(midnightConsistent.ok, true);

  for (const badTime of ["14:00 AM", "20:00 AM", "00:00 PM"]) {
    const [base] = badTime.split(" ");
    const contradiction = runSafetyGate({
      sourceEn: `Give Paracetamol 500 mg at ${base}.`,
      backTranslation: `Give Paracetamol 500 mg at ${badTime}.`,
      drugNames: ["Paracetamol"],
    });
    assert.equal(contradiction.ok, false, `expected contradiction ${badTime} to be blocked`);
  }
});

test("runSafetyGate normalizes thousands separators, simple fractions, and compound number words", () => {
  const comma = runSafetyGate({
    sourceEn: "Give Calcium 1000 mg after food.",
    backTranslation: "Give Calcium 1,000 mg after food.",
    drugNames: ["Calcium"],
  });
  assert.equal(comma.ok, true);

  const fraction = runSafetyGate({
    sourceEn: "Give Paracetamol 0.5 tablet after food.",
    backTranslation: "Give Paracetamol 1/2 tablet after food.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(fraction.ok, true);

  assert.equal(normalizeNumberWords("twenty five"), "25");
  assert.equal(normalizeNumberWords("one thousand"), "1000");

  const compound = runSafetyGate({
    sourceEn: "Give Calcium 1000 mg and Zinc 25 mg.",
    backTranslation: "Give Calcium one thousand mg and Zinc twenty five mg.",
    drugNames: ["Calcium", "Zinc"],
  });
  assert.equal(compound.ok, true);
});

test("runSafetyGate uses word-boundary drug match and flags unexpected drug modifier", () => {
  const substring = runSafetyGate({
    sourceEn: "Give Amox 250 mg after food.",
    backTranslation: "Give Amoxicillin 250 mg after food.",
    drugNames: ["Amox"],
  });
  assert.equal(substring.ok, false);
  assert.deepEqual(substring.missingDrugs, ["Amox"]);

  const modifier = runSafetyGate({
    sourceEn: "Give Penicillin 500 mg after food.",
    backTranslation: "Give Penicillin G 500 mg after food.",
    drugNames: ["Penicillin"],
  });
  assert.equal(modifier.ok, false);
  assert.deepEqual(modifier.missingDrugs, ["Penicillin"]);

  const exactModifier = runSafetyGate({
    sourceEn: "Give Penicillin G 500 mg after food.",
    backTranslation: "Give Penicillin G 500 mg after food.",
    drugNames: ["Penicillin G"],
  });
  assert.equal(exactModifier.ok, true);

  const upperFormulation = runSafetyGate({
    sourceEn: "Give Metformin 500 mg after food.",
    backTranslation: "Give Metformin XL 500 mg after food.",
    drugNames: ["Metformin"],
  });
  assert.equal(upperFormulation.ok, false);
  assert.deepEqual(upperFormulation.missingDrugs, ["Metformin"]);

  const dsFormulation = runSafetyGate({
    sourceEn: "Give Paracetamol 500 mg after food.",
    backTranslation: "Give Paracetamol DS 500 mg after food.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(dsFormulation.ok, false);
  assert.deepEqual(dsFormulation.missingDrugs, ["Paracetamol"]);
});

test("runSafetyGate blocks extra negations added in back-translation", () => {
  const result = runSafetyGate({
    sourceEn: "Take Paracetamol 500 mg after food.",
    backTranslation: "Do not take Paracetamol 500 mg after food.",
    drugNames: ["Paracetamol"],
  });
  assert.equal(result.ok, false);
  assert.ok(result.extraNegations.length > 0);
});
