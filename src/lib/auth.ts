import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDataMode, isAdminEmail } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type Admin = { id: string; email: string };

/**
 * Data Access Layer: the verified admin for this request, or null.
 * Verifies the JWT (getClaims) and the ADMIN_EMAILS allowlist. Deduplicated
 * per request with React cache().
 */
export const getCurrentAdmin = cache(async (): Promise<Admin | null> => {
  if (getDataMode() !== "live") return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const email = typeof data.claims.email === "string" ? data.claims.email.toLowerCase() : null;
  if (!email || !isAdminEmail(email)) return null;
  return { id: data.claims.sub, email };
});

/**
 * Call at the top of every Server Action and data function that touches live
 * data. Redirects to /login when there is no admin session.
 */
export async function requireAdmin(): Promise<Admin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  return admin;
}
