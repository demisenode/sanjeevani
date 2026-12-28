import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  isUserRole,
  requiredRoleForPath,
  roleHomePath,
} from "@/lib/auth";
import { getPublicEnv } from "@/lib/env";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = getPublicEnv();

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  // Project uses ES256 asymmetric JWTs; getClaims verifies locally via cached JWKS.
  const { data: claimsData } = await supabase.auth.getClaims();
  const hasUser = typeof claimsData?.claims?.sub === "string";

  const { pathname } = request.nextUrl;
  const requiredRole = requiredRoleForPath(pathname);

  if (requiredRole && !hasUser) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === "/reset-password" && !hasUser) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  // Staff pages and layouts verify full profile, role, and must_reset_password
  // via cached getStaffSession(). Only check my_role here when a signed-in user hits /login.
  if (hasUser && pathname === "/login") {
    const { data: roleData } = await supabase.rpc("my_role");
    const role = isUserRole(roleData) ? roleData : null;
    if (role) {
      const target = request.nextUrl.clone();
      target.pathname = roleHomePath(role);
      target.search = "";
      return NextResponse.redirect(target);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/login",
    "/reset-password",
    "/doctor/:path*",
    "/nurse/:path*",
    "/dispensary/:path*",
    "/reception/:path*",
    "/admin/:path*",
  ],
};
