import assert from "node:assert/strict";
import test from "node:test";
import { canRecordClinicalNote, createClinicalNoteSchema } from "../lib/clinical-notes";

const admissionId = "11111111-1111-4111-8111-111111111111";

test("createClinicalNoteSchema accepts vitals only and note only", () => {
  const vitals = createClinicalNoteSchema.parse({
    admissionId,
    bpSystolic: 120,
    bpDiastolic: 80,
    pulse: 78,
    tempC: 37.2,
    spo2: 98,
  });
  assert.equal(vitals.bpSystolic, 120);
  assert.equal(vitals.noteText, undefined);

  const note = createClinicalNoteSchema.parse({
    admissionId,
    noteText: "  Ate breakfast, no vomiting.  ",
  });
  assert.equal(note.noteText, "Ate breakfast, no vomiting.");
});

test("createClinicalNoteSchema rejects empty notes", () => {
  assert.equal(createClinicalNoteSchema.safeParse({ admissionId }).success, false);
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, noteText: "   " }).success,
    false,
  );
});

test("createClinicalNoteSchema requires both BP values and systolic above diastolic", () => {
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, bpSystolic: 120 }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, bpDiastolic: 80 }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({
      admissionId,
      bpSystolic: 80,
      bpDiastolic: 120,
    }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({
      admissionId,
      bpSystolic: 120,
      bpDiastolic: 120,
    }).success,
    false,
  );
});

test("createClinicalNoteSchema rejects out-of-range vitals and bad patient IDs", () => {
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, pulse: 10 }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, tempC: 50 }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId, spo2: 40 }).success,
    false,
  );
  assert.equal(
    createClinicalNoteSchema.safeParse({ admissionId: "bad", noteText: "Handoff" }).success,
    false,
  );
});

test("canRecordClinicalNote allows only nurse and doctor roles", () => {
  assert.equal(canRecordClinicalNote("nurse"), true);
  assert.equal(canRecordClinicalNote("doctor"), true);
  assert.equal(canRecordClinicalNote("dispensary"), false);
  assert.equal(canRecordClinicalNote("admin"), false);
  assert.equal(canRecordClinicalNote(null), false);
});
