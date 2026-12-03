import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getSupabasePublicConfig } from "@/lib/env";
import type { Database } from "@/types/database";

export class SupabaseNotConfiguredError extends Error {
  constructor() {
    super("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
    this.name = "SupabaseNotConfiguredError";
  }
}

/**
 * User-scoped client for Server Components, Server Actions and Route Handlers.
 * Queries run as the signed-in user, so Row Level Security applies.
 * Create one per request — never share across requests.
 */
export async function createClient() {
  const config = getSupabasePublicConfig();
  if (!config) throw new SupabaseNotConfiguredError();

  const cookieStore = await cookies();
  // Session checks compare token expiry with the current time. cookies() alone
  // can resolve during a runtime prefetch (partialPrefetching), where reading
  // the clock is not allowed — this marks everything below as request-time.
  await connection();

  return createServerClient<Database>(config.url, config.publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}
