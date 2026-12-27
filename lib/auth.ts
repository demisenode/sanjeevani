import { ROLE_HOME, USER_ROLES, type UserRole } from "./constants";

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === "string" && (USER_ROLES as readonly string[]).includes(value);
}

export function roleHomePath(role: UserRole): string {
  return ROLE_HOME[role];
}

export function requiredRoleForPath(pathname: string): UserRole | null {
  if (pathname === "/doctor" || pathname.startsWith("/doctor/")) return "doctor";
  if (pathname === "/nurse" || pathname.startsWith("/nurse/")) return "nurse";
  if (pathname === "/dispensary" || pathname.startsWith("/dispensary/")) return "dispensary";
  if (pathname === "/reception" || pathname.startsWith("/reception/")) return "receptionist";
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "admin";
  return null;
}

export function canRoleAccessPath(role: UserRole | null, pathname: string): boolean {
  const required = requiredRoleForPath(pathname);
  if (!required) return true;
  return role === required;
}

export function resolvePostLoginRedirect(role: UserRole | null): string {
  return role ? roleHomePath(role) : "/login?error=no_role";
}
