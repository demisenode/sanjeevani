import assert from "node:assert/strict";
import test from "node:test";
import {
  checkPatientNameMatch,
  fromDictateLanguageCode,
  isDocAiTerminalStatus,
  maskIdNumber,
  parseAdmissionDictateOutput,
  parseDocClassifyResult,
  parseDocExtractResult,
  parseQueryTriageResponse,
  safeSarvamErrorSummary,
  toDictateLanguageCode,
  urgencyLabelFromScore,
} from "../lib/reception-ai";

test("parseQueryTriageResponse maps valid Sarvam Prism answers", () => {
  const parsed = parseQueryTriageResponse({
    model: "sarvam-prism",
    answers: {
      category: {
        type: "choice",
        choice: "billing",
        confidence: 0.82,
        probabilities: { billing: 0.85, general: 0.1, discharge: 0.05 },
      },
      refer_clinical: {
        type: "noul",
        noul: 0.18,
      },
      urgency: {
        type: "score",
        score: 1.5,
      },
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.category, "billing");
  assert.equal(parsed.categoryConfidence, 0.82);
  assert.equal(parsed.categoryProbability, 0.85);
  assert.equal(parsed.shouldReferClinical, false);
  assert.equal(parsed.urgencyLabel, "High");
});

test("parseQueryTriageResponse flags clinical referral when noul >= 0.55", () => {
  const parsed = parseQueryTriageResponse({
    answers: {
      category: {
        type: "choice",
        choice: "other",
        confidence: 0.4,
        probabilities: { other: 0.5 },
      },
      refer_clinical: {
        type: "noul",
        noul: 0.72,
      },
      urgency: {
        type: "score",
        score: 0.9,
      },
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.shouldReferClinical, true);
  assert.equal(parsed.urgencyLabel, "Normal");
});

test("parseQueryTriageResponse returns null on unknown category", () => {
  const parsed = parseQueryTriageResponse({
    answers: {
      category: { type: "choice", choice: "unknown_bucket", confidence: 0.9, probabilities: {} },
    },
  });
  assert.equal(parsed, null);
});

test("urgencyLabelFromScore buckets low, normal, and high", () => {
  assert.equal(urgencyLabelFromScore(0.2), "Low");
  assert.equal(urgencyLabelFromScore(0.8), "Normal");
  assert.equal(urgencyLabelFromScore(1.4), "High");
});

test("parseDocClassifyResult accepts known category and defaults reviewRequired to true", () => {
  const suggestion = parseDocClassifyResult({
    type: "classify",
    result: {
      type: "identity_proof",
      classification_status: "matched",
      confidence: 0.91,
      reasoning: "Shows Aadhaar layout.",
    },
  });
  assert.ok(suggestion);
  assert.equal(suggestion.category, "identity_proof");
  assert.equal(suggestion.classificationStatus, "matched");
  assert.equal(suggestion.reviewRequired, true);
});

test("parseDocClassifyResult handles unmatched type safely", () => {
  const suggestion = parseDocClassifyResult({
    result: {
      type: "mystery_form",
      classification_status: "unknown",
      review_required: true,
    },
  });
  assert.ok(suggestion);
  assert.equal(suggestion.category, null);
  assert.equal(suggestion.classificationStatus, "unknown");
});

test("parseDocExtractResult extracts non-empty known fields with confidence", () => {
  const fields = parseDocExtractResult({
    result: {
      document_type: "Aadhaar card",
      person_name: "Ramesh Verma",
      age: 54,
      phone: null,
      id_number_masked: "XXXX-XXXX-4321",
      extra_ignored: "should not appear",
    },
    annotations: {
      person_name: { confidence: 0.96 },
      age: { confidence: 0.88 },
    },
  });

  assert.equal(fields.length, 4);
  const nameField = fields.find((f) => f.key === "person_name");
  assert.deepEqual(nameField, {
    key: "person_name",
    label: "Name on document",
    value: "Ramesh Verma",
    confidence: 0.96,
  });
});

test("checkPatientNameMatch handles match, partial, mismatch, and unknown", () => {
  assert.equal(checkPatientNameMatch("Ramesh Verma", "Ramesh K. Verma").status, "match");
  assert.equal(checkPatientNameMatch("Ramesh Sharma", "Ramesh Verma").status, "partial");
  assert.equal(checkPatientNameMatch("Priya Nair", "Ramesh Verma").status, "mismatch");
  assert.equal(checkPatientNameMatch(null, "Ramesh Verma").status, "unknown");
});

test("isDocAiTerminalStatus recognizes terminal statuses only", () => {
  assert.equal(isDocAiTerminalStatus("pending"), false);
  assert.equal(isDocAiTerminalStatus("running"), false);
  assert.equal(isDocAiTerminalStatus("accepted"), false);
  assert.equal(isDocAiTerminalStatus("completed"), true);
  assert.equal(isDocAiTerminalStatus("partially_completed"), true);
  assert.equal(isDocAiTerminalStatus("failed"), true);
  assert.equal(isDocAiTerminalStatus("rejected"), true);
});

test("maskIdNumber keeps only last 4 alphanumeric characters", () => {
  assert.equal(maskIdNumber("1234 5678 9012"), "XXXX-9012");
  assert.equal(maskIdNumber("ABCDE1234F"), "XXXX-234F");
  assert.equal(maskIdNumber("4321"), "XXXX-4321");
  assert.equal(maskIdNumber("   "), "");
});

test("parseDocExtractResult masks id_number_masked server-side", () => {
  const fields = parseDocExtractResult({
    result: {
      id_number_masked: "1234 5678 9012",
    },
  });
  assert.equal(fields[0]?.value, "XXXX-9012");
});

test("safeSarvamErrorSummary strips extra fields and keeps status/message", () => {
  const summary = safeSarvamErrorSummary({
    statusCode: 422,
    message: "Invalid state payload",
    body: { secret: "patient phone 9999999999" },
  });
  assert.deepEqual(summary, {
    statusCode: 422,
    message: "Invalid state payload",
  });
});

test("toDictateLanguageCode and fromDictateLanguageCode map Odia correctly", () => {
  assert.equal(toDictateLanguageCode("od-IN"), "or-IN");
  assert.equal(toDictateLanguageCode("hi-IN"), "hi-IN");
  assert.equal(toDictateLanguageCode(null), "auto");
  assert.equal(fromDictateLanguageCode("or-IN"), "od-IN");
  assert.equal(fromDictateLanguageCode("ta-IN"), "ta-IN");
  assert.equal(fromDictateLanguageCode("xx-ZZ"), null);
});

test("parseAdmissionDictateOutput parses JSON string and validates bounds", () => {
  const parsed = parseAdmissionDictateOutput(
    '```json\n{"full_name":"Asha Devi","age":58,"phone":"9876543210","attendant_name":"Ramesh","attendant_phone":null,"language":"or-IN"}\n```',
  );
  assert.deepEqual(parsed, {
    fullName: "Asha Devi",
    age: 58,
    phone: "9876543210",
    attendantName: "Ramesh",
    attendantPhone: null,
    language: "od-IN",
  });
});

test("parseAdmissionDictateOutput drops out-of-range age and empty objects", () => {
  assert.equal(parseAdmissionDictateOutput({ full_name: null, age: 250 }), null);
  assert.equal(parseAdmissionDictateOutput("not json"), null);
});

test("parseAdmissionDictateOutput unwraps live DictateOutput { text, degraded, usage }", () => {
  const parsed = parseAdmissionDictateOutput({
    degraded: null,
    text: '{"full_name":"Asha Devi","age":58,"phone":"9876543210","attendant_name":"Ramesh","attendant_phone":"9123456780","language":"hi-IN"}',
    usage: {},
  });
  assert.deepEqual(parsed, {
    fullName: "Asha Devi",
    age: 58,
    phone: "9876543210",
    attendantName: "Ramesh",
    attendantPhone: "9123456780",
    language: "hi-IN",
  });
});
