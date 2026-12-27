import assert from "node:assert/strict";
import test from "node:test";
import {
  canRoleAccessPath,
  isUserRole,
  requiredRoleForPath,
  resolvePostLoginRedirect,
} from "../lib/auth";
import {
  completePasswordResetSchema,
  STAFF_CODE_REGEX,
  staffStatusSchema,
} from "../lib/admin";

test("isUserRole validates only staff roles", () => {
  assert.equal(isUserRole("doctor"), true);
  assert.equal(isUserRole("nurse"), true);
  assert.equal(isUserRole("dispensary"), true);
  assert.equal(isUserRole("receptionist"), true);
  assert.equal(isUserRole("admin"), true);
  assert.equal(isUserRole("superadmin"), false);
  assert.equal(isUserRole(null), false);
});

test("requiredRoleForPath protects role workspaces only", () => {
  assert.equal(requiredRoleForPath("/doctor"), "doctor");
  assert.equal(requiredRoleForPath("/doctor/orders"), "doctor");
  assert.equal(requiredRoleForPath("/nurse"), "nurse");
  assert.equal(requiredRoleForPath("/dispensary"), "dispensary");
  assert.equal(requiredRoleForPath("/reception"), "receptionist");
  assert.equal(requiredRoleForPath("/reception/documents"), "receptionist");
  assert.equal(requiredRoleForPath("/admin"), "admin");
  assert.equal(requiredRoleForPath("/admin/staff"), "admin");
  assert.equal(requiredRoleForPath("/login"), null);
  assert.equal(requiredRoleForPath("/reset-password"), null);
  assert.equal(requiredRoleForPath("/b/abc123"), null);
});

test("canRoleAccessPath enforces strict role separation", () => {
  assert.equal(canRoleAccessPath("doctor", "/doctor"), true);
  assert.equal(canRoleAccessPath("doctor", "/nurse"), false);
  assert.equal(canRoleAccessPath("doctor", "/admin"), false);
  assert.equal(canRoleAccessPath("nurse", "/dispensary"), false);
  assert.equal(canRoleAccessPath("dispensary", "/dispensary"), true);
  assert.equal(canRoleAccessPath("receptionist", "/reception"), true);
  assert.equal(canRoleAccessPath("receptionist", "/reception/patients"), true);
  assert.equal(canRoleAccessPath("receptionist", "/nurse"), false);
  assert.equal(canRoleAccessPath("receptionist", "/admin/audit"), false);
  assert.equal(canRoleAccessPath("doctor", "/reception"), false);
  assert.equal(canRoleAccessPath("nurse", "/reception/queries"), false);
  assert.equal(canRoleAccessPath("admin", "/admin"), true);
  assert.equal(canRoleAccessPath("admin", "/admin/staff"), true);
  assert.equal(canRoleAccessPath("admin", "/admin/beds"), true);
  assert.equal(canRoleAccessPath("admin", "/admin/audit"), true);
  assert.equal(canRoleAccessPath("admin", "/doctor"), false);
  assert.equal(canRoleAccessPath("admin", "/nurse"), false);
  assert.equal(canRoleAccessPath("admin", "/dispensary"), false);
  assert.equal(canRoleAccessPath("admin", "/reception"), false);
  assert.equal(canRoleAccessPath(null, "/doctor"), false);
  assert.equal(canRoleAccessPath(null, "/admin"), false);
  assert.equal(canRoleAccessPath(null, "/b/token"), true);
});

test("resolvePostLoginRedirect sends each role to its workspace", () => {
  assert.equal(resolvePostLoginRedirect("doctor"), "/doctor");
  assert.equal(resolvePostLoginRedirect("nurse"), "/nurse");
  assert.equal(resolvePostLoginRedirect("dispensary"), "/dispensary");
  assert.equal(resolvePostLoginRedirect("receptionist"), "/reception");
  assert.equal(resolvePostLoginRedirect("admin"), "/admin");
  assert.equal(resolvePostLoginRedirect(null), "/login?error=no_role");
});

test("admin schemas validate staff codes, status reasons, and reset passwords", () => {
  assert.equal(STAFF_CODE_REGEX.test("SJ-ADM-001"), true);
  assert.equal(STAFF_CODE_REGEX.test("SJ-NUR-1234"), true);
  assert.equal(STAFF_CODE_REGEX.test("SJ-XYZ-001"), false);
  assert.equal(STAFF_CODE_REGEX.test("SJ-NUR-01"), false);

  assert.equal(staffStatusSchema.safeParse({ active: false, reason: "Left role" }).success, true);
  assert.equal(staffStatusSchema.safeParse({ active: false, reason: "no" }).success, false);

  assert.equal(completePasswordResetSchema.safeParse({ password: "short" }).success, false);
  assert.equal(
    completePasswordResetSchema.safeParse({ password: "ValidPassword123!" }).success,
    true,
  );
});
