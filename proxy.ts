import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  canRoleAccessPath,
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

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const requiredRole = requiredRoleForPath(pathname);

  if (requiredRole && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (user && (requiredRole || pathname === "/login" || pathname === "/")) {
    const { data: roleData } = await supabase.rpc("my_role");
    const role = isUserRole(roleData) ? roleData : null;

    if (requiredRole) {
      if (!role) {
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = "/login";
        loginUrl.searchParams.set("error", "no_role");
        return NextResponse.redirect(loginUrl);
      }
      if (!canRoleAccessPath(role, pathname)) {
        const target = request.nextUrl.clone();
        target.pathname = roleHomePath(role);
        target.search = "";
        return NextResponse.redirect(target);
      }
    } else if (role && (pathname === "/login" || pathname === "/")) {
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
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|wav|mp3)$).*)",
  ],
};
