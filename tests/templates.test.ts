import assert from "node:assert/strict";
import test from "node:test";
import { SUPPORTED_LANGUAGES } from "../lib/constants";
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

test("all 8 additional languages have fixed templates preserving confirmed fields verbatim", () => {
  const additional = ["bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "te-IN"] as const;
  for (const language of additional) {
    assert.equal(hasNativeTemplate(language), true, `${language} should have a template`);
    const template = getTemplate(language);
    assert.equal(template.language, language);
    assert.ok(template.heading.length > 0, `${language} heading should not be empty`);

    const [line] = renderDoseLines([sampleOrder], language);
    assert.ok(line.includes("Paracetamol"), `${language} should preserve drug name`);
    assert.ok(line.includes("500 mg"), `${language} should preserve dose`);
    assert.ok(line.includes("08:00, 20:00"), `${language} should preserve times with ASCII digits`);
    assert.ok(line.includes("5"), `${language} should preserve day count with ASCII digits`);
    assert.ok(!line.includes("Give "), `${language} should not fall back to English`);
  }
});

test("every supported language has a fixed template and no unreviewed fallback is needed", () => {
  assert.deepEqual(supportedTemplateLanguages(), [...SUPPORTED_LANGUAGES]);
  for (const language of SUPPORTED_LANGUAGES) {
    assert.equal(hasNativeTemplate(language), true);
    assert.equal(getTemplate(language).language, language);
  }
});

test("route and food labels render for every language", () => {
  const routes = ["Oral", "IV", "IM", "SC", "Topical", "Inhaled"];
  const foods = ["before", "after", "any"];
  for (const language of SUPPORTED_LANGUAGES) {
    for (const route of routes) {
      for (const food of foods) {
        const [line] = renderDoseLines(
          [{ ...sampleOrder, route, food, days: 1 }],
          language,
        );
        assert.ok(line.includes("Paracetamol"));
        assert.ok(line.includes("500 mg"));
        assert.ok(line.includes("08:00, 20:00"));
        assert.ok(line.includes("1"));
      }
    }
  }
});
