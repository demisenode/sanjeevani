import assert from "node:assert/strict";
import test from "node:test";
import {
  draftInstructionSchema,
  draftSourceMatchesActiveOrders,
  publishInstructionSchema,
} from "../lib/instructions";
import { chunkTextForMayura } from "../lib/safety-gate";
import {
  TTS_DEFAULT_PACE,
  TTS_DEFAULT_VOICE,
  TTS_MAX_CHARS,
  TTS_MODEL,
  computeTtsCacheKey,
  concatWavBuffers,
  ttsCachePath,
} from "../lib/sarvam/tts";

const sampleOrder = {
  drug_name: "Paracetamol",
  dose: "500 mg",
  route: "Oral",
  times: ["08:00", "20:00"],
  food: "after",
  days: 5,
};

function makeFmt(sampleRate = 8000): Buffer {
  const fmt = Buffer.alloc(16);
  fmt.writeUInt16LE(1, 0);
  fmt.writeUInt16LE(1, 2);
  fmt.writeUInt32LE(sampleRate, 4);
  fmt.writeUInt32LE(sampleRate * 2, 8);
  fmt.writeUInt16LE(2, 12);
  fmt.writeUInt16LE(16, 14);
  return fmt;
}

function makeWav(fmt: Buffer, data: Buffer): Buffer {
  const fmtChunk = Buffer.alloc(8 + fmt.length);
  fmtChunk.write("fmt ", 0, "ascii");
  fmtChunk.writeUInt32LE(fmt.length, 4);
  fmt.copy(fmtChunk, 8);

  const dataChunk = Buffer.alloc(8 + data.length);
  dataChunk.write("data", 0, "ascii");
  dataChunk.writeUInt32LE(data.length, 4);
  data.copy(dataChunk, 8);

  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(4 + fmtChunk.length + dataChunk.length, 4);
  header.write("WAVE", 8, "ascii");

  return Buffer.concat([header, fmtChunk, dataChunk]);
}

test("draftInstructionSchema validates UUID, supported language, and defaults", () => {
  const parsed = draftInstructionSchema.parse({
    admissionId: "11111111-1111-4111-8111-111111111111",
    language: "hi-IN",
    adviceEn: "  Drink warm water.  ",
  });
  assert.equal(parsed.adviceEn, "Drink warm water.");
  assert.equal(parsed.translationMode, "formal");
  assert.equal(parsed.demoTamper, false);

  assert.equal(
    draftInstructionSchema.parse({
      admissionId: "11111111-1111-4111-8111-111111111111",
      language: "hi-IN",
      translationMode: "modern-colloquial",
    }).translationMode,
    "modern-colloquial",
  );

  assert.equal(
    draftInstructionSchema.safeParse({
      admissionId: "11111111-1111-4111-8111-111111111111",
      language: "hi-IN",
      translationMode: "poetic",
    }).success,
    false,
  );

  assert.equal(
    draftInstructionSchema.safeParse({
      admissionId: "11111111-1111-4111-8111-111111111111",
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

test("draftSourceMatchesActiveOrders detects order changes after draft", () => {
  const schedule =
    "Give Paracetamol 500 mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.";

  assert.equal(draftSourceMatchesActiveOrders(schedule, [sampleOrder]), true);
  assert.equal(
    draftSourceMatchesActiveOrders(`${schedule}\nDrink warm water.`, [sampleOrder]),
    true,
  );
  assert.equal(
    draftSourceMatchesActiveOrders(schedule, [{ ...sampleOrder, dose: "250 mg" }]),
    false,
  );
  assert.equal(
    draftSourceMatchesActiveOrders(schedule, [sampleOrder, { ...sampleOrder, drug_name: "Cetirizine" }]),
    false,
  );
  assert.equal(draftSourceMatchesActiveOrders(schedule, []), false);
});

test("draftSourceMatchesActiveOrders tie-breaks deterministically by id when created_at matches", () => {
  const orderA = {
    ...sampleOrder,
    id: "00000000-0000-4000-8000-00000000000a",
    created_at: "2026-01-01T10:00:00.000Z",
    drug_name: "Amoxicillin",
  };
  const orderB = {
    ...sampleOrder,
    id: "00000000-0000-4000-8000-00000000000b",
    created_at: "2026-01-01T10:00:00.000Z",
    drug_name: "Paracetamol",
  };
  const canonicalSource = [
    "Give Amoxicillin 500 mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.",
    "Give Paracetamol 500 mg by mouth after food at 08:00 in the morning, 20:00 at night for 5 days.",
  ].join("\n");

  assert.equal(draftSourceMatchesActiveOrders(canonicalSource, [orderA, orderB]), true);
  assert.equal(draftSourceMatchesActiveOrders(canonicalSource, [orderB, orderA]), true);
});

test("TTS cache key is deterministic and sensitive to every input", () => {
  const base = {
    model: TTS_MODEL,
    voice: TTS_DEFAULT_VOICE,
    language: "hi-IN",
    pace: TTS_DEFAULT_PACE,
    text: "Take this medicine.",
  };
  const key = computeTtsCacheKey(base);
  assert.equal(key, computeTtsCacheKey({ ...base }));
  assert.equal(key.length, 64);
  assert.notEqual(key, computeTtsCacheKey({ ...base, text: "Take that medicine." }));
  assert.notEqual(key, computeTtsCacheKey({ ...base, language: "ta-IN" }));
  assert.notEqual(key, computeTtsCacheKey({ ...base, voice: "another_voice" }));
  assert.notEqual(key, computeTtsCacheKey({ ...base, pace: 1 }));
  assert.equal(ttsCachePath(key), `tts/${key}.wav`);
});

test("long TTS text is chunked under the limit without losing words", () => {
  const line = "Take Paracetamol 500 mg after food at 08:00 and 20:00 for 5 days. ";
  const script = line.repeat(80).trim();
  assert.ok(script.length > TTS_MAX_CHARS);

  const chunks = chunkTextForMayura(script, TTS_MAX_CHARS);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= TTS_MAX_CHARS);
  }
  assert.equal(
    chunks.join(" ").replace(/\s+/g, " "),
    script.replace(/\s+/g, " "),
  );
});

test("concatWavBuffers joins PCM data and keeps the fmt header", () => {
  const fmt = makeFmt();
  const first = makeWav(fmt, Buffer.from([1, 2, 3, 4]));
  const second = makeWav(fmt, Buffer.from([5, 6, 7, 8]));
  const joined = concatWavBuffers([first, second]);
  const expected = makeWav(fmt, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]));

  assert.equal(joined.toString("ascii", 0, 4), "RIFF");
  assert.equal(joined.readUInt32LE(4), joined.length - 8);
  assert.deepEqual(joined, expected);
});

test("concatWavBuffers rejects different formats", () => {
  const first = makeWav(makeFmt(8000), Buffer.from([1, 2]));
  const second = makeWav(makeFmt(16000), Buffer.from([3, 4]));
  assert.throws(() => concatWavBuffers([first, second]), /different formats/);
});
