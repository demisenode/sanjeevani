import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCoworkRanking,
  buildCoworkUserPrompt,
  buildFallbackCoworkSummary,
} from "../lib/cowork";

const NOW = new Date("2026-12-28T10:00:00.000Z").getTime();

test("ranks urgent family question above overdue dose, held dose, stale guide, and upcoming items", () => {
  const { items, totals } = buildCoworkRanking(
    {
      admissions: [
        { id: "adm-1", bed_number: "1", discharge_ready_at: null },
        { id: "adm-2", bed_number: "2", discharge_ready_at: null },
        { id: "adm-3", bed_number: "3", discharge_ready_at: null },
        { id: "adm-4", bed_number: "4", discharge_ready_at: null },
        { id: "adm-5", bed_number: "5", discharge_ready_at: null },
      ],
      questions: [
        { id: "q-1", admission_id: "adm-2", urgent: true, status: "open" },
        { id: "q-2", admission_id: "adm-5", urgent: false, status: "answered" },
      ],
      doses: [
        // Bed 1: overdue by 45 min
        {
          id: "d-1",
          admission_id: "adm-1",
          due_at: new Date(NOW - 45 * 60_000).toISOString(),
          status: "due",
          recorded_at: null,
        },
        // Bed 3: held 2 hours ago
        {
          id: "d-2",
          admission_id: "adm-3",
          due_at: new Date(NOW - 3 * 3600_000).toISOString(),
          status: "held",
          recorded_at: new Date(NOW - 2 * 3600_000).toISOString(),
        },
        // Bed 5: due in 30 min (upcoming)
        {
          id: "d-3",
          admission_id: "adm-5",
          due_at: new Date(NOW + 30 * 60_000).toISOString(),
          status: "due",
          recorded_at: null,
        },
      ],
      orders: [{ id: "o-1", admission_id: "adm-5", status: "prescribed" }],
      instructions: [{ id: "i-1", admission_id: "adm-4", status: "stale" }],
    },
    NOW,
  );

  assert.deepEqual(
    items.map((item) => item.bedNumber),
    ["2", "1", "3", "4", "5"],
  );
  assert.equal(items[0].severity, "critical");
  assert.equal(items[0].jumpSection, "questions");
  assert.equal(items[1].severity, "critical");
  assert.equal(items[1].jumpSection, "doses");
  assert.equal(items[2].severity, "warning");
  assert.equal(items[3].jumpSection, "clearance");
  assert.equal(items[4].severity, "info");

  assert.equal(totals.admittedBeds, 5);
  assert.equal(totals.urgentQuestions, 1);
  assert.equal(totals.overdueDoses, 1);
  assert.equal(totals.heldOrMissedDoses, 1);
  assert.equal(totals.staleGuides, 1);
  assert.equal(totals.dueSoonDoses, 1);
  assert.equal(totals.pendingDispense, 1);
});

test("ignores clear beds and old held doses outside 12h window", () => {
  const { items, totals } = buildCoworkRanking(
    {
      admissions: [
        { id: "adm-a", bed_number: "1", discharge_ready_at: null },
        { id: "adm-b", bed_number: "2", discharge_ready_at: null },
      ],
      questions: [],
      doses: [
        {
          id: "d-old",
          admission_id: "adm-a",
          due_at: new Date(NOW - 20 * 3600_000).toISOString(),
          status: "missed",
          recorded_at: new Date(NOW - 18 * 3600_000).toISOString(),
        },
        {
          id: "d-later",
          admission_id: "adm-b",
          due_at: new Date(NOW + 4 * 3600_000).toISOString(),
          status: "due",
          recorded_at: null,
        },
      ],
      orders: [{ id: "o-disp", admission_id: "adm-a", status: "dispensed" }],
      instructions: [{ id: "i-ok", admission_id: "adm-b", status: "approved" }],
    },
    NOW,
  );

  assert.equal(items.length, 0);
  assert.equal(totals.admittedBeds, 2);
  assert.match(buildFallbackCoworkSummary("urgent", items, totals), /All 2 admitted beds are clear/);
});

test("builds valid prompt JSON and fallback summaries for all modes", () => {
  const { items, totals } = buildCoworkRanking(
    {
      admissions: [{ id: "adm-1", bed_number: "3", discharge_ready_at: null }],
      questions: [{ id: "q-1", admission_id: "adm-1", urgent: true, status: "open" }],
      doses: [],
      orders: [],
      instructions: [],
    },
    NOW,
  );

  const parsed = JSON.parse(buildCoworkUserPrompt("handover", items, totals)) as {
    mode: string;
    ranked_beds: Array<{ rank: number; bed: string }>;
  };
  assert.equal(parsed.mode, "handover");
  assert.equal(parsed.ranked_beds[0].rank, 1);
  assert.equal(parsed.ranked_beds[0].bed, "3");

  assert.match(buildFallbackCoworkSummary("urgent", items, totals), /Bed 3 is #1 priority/);
  assert.match(buildFallbackCoworkSummary("shift_left", items, totals), /Left on shift:/);
  assert.match(buildFallbackCoworkSummary("handover", items, totals), /Handover brief:/);
});
