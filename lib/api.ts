import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import type { UserRole } from "@/lib/constants";
import { getStaffSession, type StaffSession } from "@/lib/supabase/server";

export type StaffRoleResult =
  | { session: StaffSession; error: null }
  | { session: null; error: NextResponse };

export async function requireStaffRole(
  allowedRoles: ReadonlyArray<UserRole>,
  forbiddenMessage = "You do not have access to this action.",
): Promise<StaffRoleResult> {
  const session = await getStaffSession();
  if (!session) {
    return {
      session: null,
      error: NextResponse.json({ error: "Sign in required." }, { status: 401 }),
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      session: null,
      error: NextResponse.json({ error: forbiddenMessage }, { status: 403 }),
    };
  }
  return { session, error: null };
}

export type ParseJsonResult<T> =
  | { data: T; error: null }
  | { data: null; error: NextResponse };

export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<ParseJsonResult<T>> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      data: null,
      error: NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      data: null,
      error: NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request body." },
        { status: 400 },
      ),
    };
  }

  return { data: parsed.data, error: null };
}

export type ParseUuidResult =
  | { id: string; error: null }
  | { id: null; error: NextResponse };

export function parseUuidParam(raw: string, label = "ID"): ParseUuidResult {
  const parsed = z.uuid().safeParse(raw);
  if (!parsed.success) {
    return {
      id: null,
      error: NextResponse.json({ error: `Invalid ${label}.` }, { status: 400 }),
    };
  }
  return { id: parsed.data, error: null };
}

/**
 * Only return raw database messages for explicit PL/pgSQL domain raises (P0001).
 * Unexpected Postgres errors are logged server-side and replaced with a generic message.
 */
export function safeRpcErrorResponse(
  error: { code?: string; message?: string },
  fallbackMessage: string,
  logContext: string,
): NextResponse {
  if (error.code === "P0001" && error.message) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  console.error(`[${logContext}] RPC failed:`, error);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}
