import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Marks an allowlisted user as admin in public.users — the flag RLS checks.
 * Service role only: users can never set it themselves. Callers must have
 * verified the email against ADMIN_EMAILS first.
 */
export async function syncAdminFlag(userId: string, email: string): Promise<boolean> {
  const { error } = await createAdminClient()
    .from("users")
    .upsert({ id: userId, email: email.toLowerCase(), is_admin: true }, { onConflict: "id" });
  if (error) console.error("[auth] admin sync failed", error.message);
  return !error;
}
