import "server-only";

import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicEnv } from "@/lib/env";
import { isUserRole } from "@/lib/auth";
import type { UserRole } from "@/lib/constants";

export async function createSupabaseServerClient() {
  const env = getPublicEnv();
  const cookieStore = await cookies();

  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Server Components cannot mutate cookies; proxy.ts handles refresh.
          }
        },
      },
    },
  );
}

export interface StaffSession {
  userId: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  mustResetPassword: boolean;
}

export const getStaffSession = cache(async (): Promise<StaffSession | null> => {
  const supabase = await createSupabaseServerClient();
  // Project uses ES256 asymmetric JWTs; getClaims verifies locally via cached JWKS.
  const { data: claimsData, error: authError } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  const userId = typeof claims?.sub === "string" ? claims.sub : null;

  if (authError || !userId) return null;

  const { data: profile, error: profileError } = await supabase
    .from("staff_profiles")
    .select("full_name, role, is_active, must_reset_password")
    .eq("id", userId)
    .single();

  if (profileError || !profile || !isUserRole(profile.role)) return null;
  if (profile.is_active === false) return null;

  return {
    userId,
    email: typeof claims?.email === "string" ? claims.email : null,
    fullName: profile.full_name,
    role: profile.role,
    isActive: true,
    mustResetPassword: Boolean(profile.must_reset_password),
  };
});
