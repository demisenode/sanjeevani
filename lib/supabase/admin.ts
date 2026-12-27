import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

// Strictly for server-only tasks: bedside_links, /b/[token], bedside-audio signed URLs,
// and Auth Admin API user management inside /api/admin/staff/**.
// Never call staff SQL RPCs (create_order, dispense_order, record_dose, stop_order, admin_*) with this client.
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
