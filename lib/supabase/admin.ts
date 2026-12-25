import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

// Strictly for server-only tasks: bedside_links, /b/[token], and bedside-audio signed URLs.
// Never call staff RPCs (create_order, dispense_order, record_dose, stop_order) with this client.
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
