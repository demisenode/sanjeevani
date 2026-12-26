import assert from "node:assert/strict";
import test from "node:test";
import { splitNegationSegments } from "../lib/negation-highlight";

test("splitNegationSegments highlights English negations on word boundaries only", () => {
  const segments = splitNegationSegments("Do not take another dose. Note: avoid alcohol.");
  const highlighted = segments.filter((s) => s.isNegation).map((s) => s.text);
  assert.deepEqual(highlighted, ["Do not", "avoid"]);
  assert.equal(segments.map((s) => s.text).join(""), "Do not take another dose. Note: avoid alcohol.");
});

test("splitNegationSegments preserves Devanagari matras without splitting words", () => {
  const input = "खाना खाने के बाद लें। खाली पेट न लें और खुराक बंद नहीं करें।";
  const segments = splitNegationSegments(input);
  const highlighted = segments.filter((s) => s.isNegation).map((s) => s.text);
  assert.deepEqual(highlighted, ["न", "नहीं"]);
  // Round-trip equality guarantees no combining mark or character was lost or split.
  assert.equal(segments.map((s) => s.text).join(""), input);
  // "खाना" must remain an unhighlighted intact word.
  const khanaSeg = segments.find((s) => s.text.includes("खाना"));
  assert.equal(khanaSeg?.isNegation, false);
});

test("splitNegationSegments highlights Tamil negations cleanly", () => {
  const input = "வெறும் வயிற்றில் கொடுக்க வேண்டாம். அளவை மாற்ற கூடாது.";
  const segments = splitNegationSegments(input);
  const highlighted = segments.filter((s) => s.isNegation).map((s) => s.text);
  assert.deepEqual(highlighted, ["வேண்டாம்", "கூடாது"]);
  assert.equal(segments.map((s) => s.text).join(""), input);
});

test("splitNegationSegments handles contractions and empty input", () => {
  assert.deepEqual(splitNegationSegments(""), []);
  const segments = splitNegationSegments("Don't skip doses; can't take without water.");
  assert.deepEqual(
    segments.filter((s) => s.isNegation).map((s) => s.text),
    ["Don't", "can't", "without"],
  );
});
