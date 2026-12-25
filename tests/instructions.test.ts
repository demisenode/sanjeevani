import assert from "node:assert/strict";
import test from "node:test";
import { draftInstructionSchema, publishInstructionSchema } from "../lib/instructions";

test("draftInstructionSchema validates UUID, supported language, and defaults", () => {
  const parsed = draftInstructionSchema.parse({
    patientId: "11111111-1111-4111-8111-111111111111",
    language: "hi-IN",
    adviceEn: "  Drink warm water.  ",
  });
  assert.equal(parsed.adviceEn, "Drink warm water.");
  assert.equal(parsed.demoTamper, false);

  assert.equal(
    draftInstructionSchema.safeParse({
      patientId: "11111111-1111-4111-8111-111111111111",
      language: "fr-FR",
    }).success,
    false,
  );
});

test("publishInstructionSchema requires a valid UUID", () => {
  assert.equal(publishInstructionSchema.safeParse({ id: "bad" }).success, false);
  assert.equal(
    publishInstructionSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111" }).success,
    true,
  );
});
