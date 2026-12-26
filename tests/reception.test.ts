import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelAdmission,
  canExecuteDischarge,
  canMarkDischargeReady,
  canTransitionQuery,
  clearClinicalSchema,
  countActiveOrders,
  createAdmissionSchema,
  createQuerySchema,
  getDocumentChecklistWarnings,
  queryActionSchema,
  transferBedSchema,
  updateIdentitySchema,
  withdrawReadySchema,
} from "../lib/reception";

const uuid = "11111111-1111-4111-8111-111111111111";

test("createAdmissionSchema accepts new patient and returning patient payloads", () => {
  const newPatient = createAdmissionSchema.safeParse({
    patientId: null,
    fullName: "  Asha Devi  ",
    age: 58,
    phone: "+91-90000-00101",
    attendantName: "",
    attendantPhone: "",
    language: "hi-IN",
    bedId: uuid,
  });
  assert.equal(newPatient.success, true);
  if (newPatient.success) {
    assert.equal(newPatient.data.fullName, "Asha Devi");
    assert.equal(newPatient.data.attendantName, null);
  }

  const missingPhone = createAdmissionSchema.safeParse({
    fullName: "Asha Devi",
    age: 58,
    phone: " ",
    language: "hi-IN",
    bedId: uuid,
  });
  assert.equal(missingPhone.success, false);

  const returning = createAdmissionSchema.safeParse({
    patientId: uuid,
    language: "ta-IN",
    bedId: uuid,
  });
  assert.equal(returning.success, true);
});

test("updateIdentitySchema, transferBedSchema, clearClinicalSchema and withdrawReadySchema validate", () => {
  assert.equal(
    updateIdentitySchema.safeParse({
      fullName: "Asha Devi",
      age: 58,
      phone: "+91-90000-00101",
      attendantName: "",
      attendantPhone: "",
      language: "hi-IN",
    }).success,
    true,
  );
  assert.equal(updateIdentitySchema.safeParse({ fullName: "A", age: 200, phone: "1", language: "hi-IN" }).success, false);
  assert.equal(transferBedSchema.safeParse({ bedId: "bad" }).success, false);
  assert.equal(
    clearClinicalSchema.parse({
      allergies: [" Penicillin ", "Penicillin", ""],
      diagnosis: "  Fever  ",
    }).allergies.join(","),
    "Penicillin",
  );
  assert.equal(clearClinicalSchema.safeParse({ allergies: [], diagnosis: "  " }).success, false);
  assert.equal(withdrawReadySchema.safeParse({ reason: "  " }).success, false);
  assert.equal(withdrawReadySchema.safeParse({ reason: "Need another course" }).success, true);
});

test("checklist warnings flag missing ID proof and admission consent without blocking", () => {
  const warnings = getDocumentChecklistWarnings([]);
  assert.deepEqual(
    warnings.map((warning) => warning.kind),
    ["identity_proof", "admission_consent"],
  );
  assert.deepEqual(getDocumentChecklistWarnings(["identity_proof"]).map((w) => w.kind), [
    "admission_consent",
  ]);
  assert.deepEqual(getDocumentChecklistWarnings(["identity_proof", "admission_consent"]), []);
});

test("discharge readiness helpers allow completed orders and block active orders/due doses", () => {
  assert.equal(
    canMarkDischargeReady({ status: "admitted", clinicallyCleared: true, activeOrderCount: 0 }).allowed,
    true,
  );
  assert.equal(
    canMarkDischargeReady({ status: "admitted", clinicallyCleared: false, activeOrderCount: 0 }).allowed,
    false,
  );
  assert.equal(
    canMarkDischargeReady({ status: "admitted", clinicallyCleared: true, activeOrderCount: 1 }).allowed,
    false,
  );
  assert.equal(
    canExecuteDischarge({
      status: "admitted",
      clinicallyCleared: true,
      dischargeReady: true,
      activeOrderCount: 0,
      dueDoseCount: 0,
    }).allowed,
    true,
  );
  assert.equal(
    canExecuteDischarge({
      status: "admitted",
      clinicallyCleared: true,
      dischargeReady: true,
      activeOrderCount: 0,
      dueDoseCount: 1,
    }).allowed,
    false,
  );
  assert.equal(
    canExecuteDischarge({
      status: "admitted",
      clinicallyCleared: true,
      dischargeReady: false,
      activeOrderCount: 0,
      dueDoseCount: 0,
    }).allowed,
    false,
  );
  assert.equal(countActiveOrders([{ status: "prescribed" }, { status: "completed" }, { status: "stopped" }]), 1);
});

test("cancel gate allows only uncleared stays with no clinical artifacts", () => {
  const base = {
    status: "admitted",
    clinicallyCleared: false,
    activeOrderCount: 0,
    guideCount: 0,
    linkCount: 0,
    questionCount: 0,
  };
  assert.equal(canCancelAdmission(base).allowed, true);
  assert.equal(canCancelAdmission({ ...base, clinicallyCleared: true }).allowed, false);
  assert.equal(canCancelAdmission({ ...base, questionCount: 1 }).allowed, false);
  assert.equal(canCancelAdmission({ ...base, status: "discharged" }).allowed, false);
});

test("reception query validators and transitions require category, note, and action note", () => {
  assert.equal(createQuerySchema.safeParse({ category: "general", note: "  " }).success, false);
  assert.equal(createQuerySchema.safeParse({ category: "not-real", note: "Hello" }).success, false);
  assert.equal(createQuerySchema.safeParse({ category: "general", note: "Call family back" }).success, true);
  assert.equal(queryActionSchema.safeParse({ note: "" }).success, false);
  assert.equal(queryActionSchema.safeParse({ note: "Resolved at desk" }).success, true);
  assert.equal(canTransitionQuery("open", "resolve"), true);
  assert.equal(canTransitionQuery("open", "refer"), true);
  assert.equal(canTransitionQuery("resolved", "refer"), false);
  assert.equal(canTransitionQuery("referred_clinical", "resolve"), false);
});
