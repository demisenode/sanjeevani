import assert from "node:assert/strict";
import test from "node:test";
import {
  OVERDUE_THRESHOLD_MS,
  createOrderSchema,
  dispenseOrderSchema,
  findAllergyConflicts,
  findOrderWarnings,
  formatDateTimeIST,
  formatTimeIST,
  isActiveOrderStatus,
  isDoseOverdue,
  recordDoseSchema,
} from "../lib/orders";

test("findOrderWarnings flags case-insensitive allergy name match", () => {
  const warnings = findOrderWarnings("Amoxicillin (Penicillin)", ["Penicillin"], []);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].kind, "allergy");
  assert.match(warnings[0].label, /Penicillin/);
});

test("findOrderWarnings flags reverse allergy match", () => {
  const warnings = findOrderWarnings("penicillin", ["Penicillin V"], []);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].kind, "allergy");
});

test("findOrderWarnings flags duplicate active order once", () => {
  const warnings = findOrderWarnings("paracetamol 500", [], ["Paracetamol", "Paracetamol IV"]);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].kind, "duplicate");
});

test("findOrderWarnings returns both allergy and duplicate warnings when both match", () => {
  const warnings = findOrderWarnings("Penicillin G", ["Penicillin"], ["Penicillin G"]);
  assert.equal(warnings.length, 2);
  assert.deepEqual(
    warnings.map((w) => w.kind),
    ["allergy", "duplicate"],
  );
});

test("findOrderWarnings returns empty when no allergy or duplicate matches", () => {
  assert.deepEqual(findOrderWarnings("Cetirizine", ["Penicillin"], ["Paracetamol"]), []);
});

test("completed and stopped orders are not active; prescribed and dispensed are active", () => {
  assert.equal(isActiveOrderStatus("prescribed"), true);
  assert.equal(isActiveOrderStatus("dispensed"), true);
  assert.equal(isActiveOrderStatus("completed"), false);
  assert.equal(isActiveOrderStatus("stopped"), false);
});

test("findAllergyConflicts flags active drugs matching recorded allergies once", () => {
  const conflicts = findAllergyConflicts(
    ["Penicillin"],
    ["Amoxicillin (Penicillin)", "Paracetamol", "penicillin V"],
  );
  assert.equal(conflicts.length, 2);
  assert.equal(conflicts.every((warning) => warning.kind === "allergy"), true);
  assert.deepEqual(findAllergyConflicts([], ["Paracetamol"]), []);
});

test("isDoseOverdue triggers strictly after 30 minutes for due doses only", () => {
  const now = Date.parse("2026-12-26T09:00:00Z");
  const exactlyThirty = new Date(now - OVERDUE_THRESHOLD_MS).toISOString();
  const thirtyOne = new Date(now - OVERDUE_THRESHOLD_MS - 60_000).toISOString();

  assert.equal(isDoseOverdue("due", exactlyThirty, now), false);
  assert.equal(isDoseOverdue("due", thirtyOne, now), true);
  assert.equal(isDoseOverdue("given", thirtyOne, now), false);
  assert.equal(isDoseOverdue("held", thirtyOne, now), false);
  assert.equal(isDoseOverdue("missed", thirtyOne, now), false);
  assert.equal(isDoseOverdue("cancelled", thirtyOne, now), false);
});

test("createOrderSchema validates HH:MM times, deduplicates, and sorts", () => {
  const parsed = createOrderSchema.parse({
    admissionId: "11111111-1111-4111-8111-111111111111",
    drugName: "Paracetamol",
    dose: "500 mg",
    route: "Oral",
    times: ["20:00", "08:00", "20:00"],
    food: "after",
    days: 5,
  });
  assert.deepEqual(parsed.times, ["08:00", "20:00"]);
  assert.equal(parsed.acknowledgedWarnings, false);

  assert.equal(
    createOrderSchema.safeParse({
      admissionId: "11111111-1111-4111-8111-111111111111",
      drugName: "Paracetamol",
      dose: "500 mg",
      route: "Oral",
      times: ["25:00"],
      food: "after",
      days: 5,
    }).success,
    false,
  );
});

test("dispenseOrderSchema rejects blank collector name", () => {
  assert.equal(dispenseOrderSchema.safeParse({ collectorName: "   " }).success, false);
  assert.equal(dispenseOrderSchema.safeParse({ collectorName: "Ravi Kumar" }).success, true);
});

test("recordDoseSchema requires reason for held and missed, optional for given", () => {
  assert.equal(recordDoseSchema.safeParse({ status: "given" }).success, true);
  assert.equal(recordDoseSchema.safeParse({ status: "held" }).success, false);
  assert.equal(recordDoseSchema.safeParse({ status: "missed", reason: "  " }).success, false);
  assert.equal(
    recordDoseSchema.safeParse({ status: "held", reason: "Patient vomiting" }).success,
    true,
  );
});

test("formatTimeIST and formatDateTimeIST render midnight as 00:00, not 24:00", () => {
  const midnightUtc = "2026-01-01T18:30:00Z";
  assert.equal(formatTimeIST(midnightUtc), "00:00");
  assert.match(formatDateTimeIST(midnightUtc), /00:00$/);
  assert.doesNotMatch(formatDateTimeIST(midnightUtc), /24:00/);
});
