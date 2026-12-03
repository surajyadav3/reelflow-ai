import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig, getSupabaseSecretKey } from "@/lib/env";
import { SupabaseNotConfiguredError } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

/**
 * Service-role client: BYPASSES Row Level Security.
 * Use only in trusted server code — the job runner, or after requireAdmin().
 * Never pass it (or anything derived from the key) to the browser.
 */
export function createAdminClient() {
  const config = getSupabasePublicConfig();
  const secretKey = getSupabaseSecretKey();
  if (!config || !secretKey) throw new SupabaseNotConfiguredError();

  return createClient<Database>(config.url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
