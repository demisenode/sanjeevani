import assert from "node:assert/strict";
import test from "node:test";
import {
  getTemplate,
  hasNativeTemplate,
  renderDoseLines,
  supportedTemplateLanguages,
} from "../lib/templates";

const sampleOrder = {
  drug_name: "Paracetamol",
  dose: "500 mg",
  route: "Oral",
  times: ["08:00", "20:00"],
  food: "after",
  days: 5,
};

test("en-IN template renders confirmed DB fields verbatim with international digits", () => {
  const [line] = renderDoseLines([sampleOrder], "en-IN");
  assert.equal(
    line,
    "Give Paracetamol 500 mg by mouth after food at 08:00, 20:00 for 5 days.",
  );
});

test("hi-IN template preserves drug name, dose, times, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "hi-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("08:00, 20:00"));
  assert.ok(line.includes("5 दिन"));
});

test("ta-IN template preserves drug name, dose, times, and days verbatim", () => {
  const [line] = renderDoseLines([sampleOrder], "ta-IN");
  assert.ok(line.includes("Paracetamol"));
  assert.ok(line.includes("500 mg"));
  assert.ok(line.includes("08:00, 20:00"));
  assert.ok(line.includes("5 நாட்களுக்கு"));
});

test("unreviewed languages fall back to deterministic en-IN template", () => {
  assert.equal(hasNativeTemplate("hi-IN"), true);
  assert.equal(hasNativeTemplate("ta-IN"), true);
  assert.equal(hasNativeTemplate("bn-IN"), false);
  assert.equal(getTemplate("bn-IN").language, "en-IN");
});

test("instruction drafting is limited to languages with fixed templates", () => {
  assert.deepEqual(supportedTemplateLanguages(), ["hi-IN", "en-IN", "ta-IN"]);
});
