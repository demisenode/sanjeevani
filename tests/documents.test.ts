import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DOCUMENT_BYTES,
  detectDocumentMime,
  documentReasonSchema,
  finalizeDocumentSchema,
  uploadIntentSchema,
  validateUploadedDocument,
} from "../lib/documents";

const uuid = "11111111-1111-4111-8111-111111111111";

const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

test("detectDocumentMime identifies PDF, JPEG, and PNG magic bytes only", () => {
  assert.equal(detectDocumentMime(pdfBytes), "application/pdf");
  assert.equal(detectDocumentMime(jpegBytes), "image/jpeg");
  assert.equal(detectDocumentMime(pngBytes), "image/png");
  assert.equal(detectDocumentMime(new TextEncoder().encode("hello world")), null);
  assert.equal(detectDocumentMime(new Uint8Array([0x25, 0x50])), null);
});

test("validateUploadedDocument enforces size, allowed type, and magic-byte match", () => {
  assert.deepEqual(
    validateUploadedDocument({ declaredMime: "application/pdf", bytes: pdfBytes }),
    { ok: true, mimeType: "application/pdf", sizeBytes: pdfBytes.byteLength },
  );
  const mismatch = validateUploadedDocument({
    declaredMime: "application/pdf",
    bytes: pngBytes,
  });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.match(mismatch.reason, /match/i);

  const badType = validateUploadedDocument({
    declaredMime: "text/plain",
    bytes: pdfBytes,
  });
  assert.equal(badType.ok, false);

  const empty = validateUploadedDocument({
    declaredMime: "application/pdf",
    bytes: new Uint8Array(),
  });
  assert.equal(empty.ok, false);

  const tooBig = validateUploadedDocument({
    declaredMime: "application/pdf",
    bytes: pdfBytes,
    actualSize: MAX_DOCUMENT_BYTES + 1,
  });
  assert.equal(tooBig.ok, false);
});

test("upload intent, finalize, and reason schemas validate boundaries", () => {
  const base = {
    admissionId: uuid,
    category: "identity_proof",
    label: "Aadhaar copy",
    fileName: "aadhaar.pdf",
    mimeType: "application/pdf",
    sizeBytes: 1024,
  };
  assert.equal(uploadIntentSchema.safeParse(base).success, true);
  assert.equal(
    uploadIntentSchema.safeParse({ ...base, documentId: uuid }).success,
    true,
  );
  assert.equal(
    uploadIntentSchema.safeParse({ ...base, mimeType: "application/msword" }).success,
    false,
  );
  assert.equal(
    uploadIntentSchema.safeParse({ ...base, sizeBytes: MAX_DOCUMENT_BYTES + 1 }).success,
    false,
  );
  assert.equal(uploadIntentSchema.safeParse({ ...base, label: "  " }).success, false);
  assert.equal(finalizeDocumentSchema.safeParse({ versionId: uuid }).success, true);
  assert.equal(finalizeDocumentSchema.safeParse({ versionId: "bad" }).success, false);
  assert.equal(documentReasonSchema.safeParse({ reason: "  " }).success, false);
  assert.equal(documentReasonSchema.safeParse({ reason: "Wrong file" }).success, true);
});
