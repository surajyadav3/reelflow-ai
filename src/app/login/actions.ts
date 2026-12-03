"use server";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDataMode, isAdminEmail } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { syncAdminFlag } from "@/services/admin-sync";

export type SignInState = { error: string | null; email: string };

const credentialsSchema = z.object({
  email: z.email("Enter a valid email address.").max(254).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().max(500).optional(),
});

// Same message for unknown email, wrong password and non-admin: no account enumeration.
const INVALID = "Invalid email or password.";

/** Only same-origin relative paths are allowed as post-login redirects. */
function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/dashboard";
  }
  return next;
}

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  const email = String(formData.get("email") ?? "").slice(0, 254);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? INVALID, email };
  }
  if (getDataMode() !== "live") {
    return { error: "Sign-in is unavailable until Supabase is configured.", email };
  }
  if (!isAdminEmail(parsed.data.email)) {
    return { error: INVALID, email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error || !data.user) {
    if (isAuthRetryableFetchError(error)) {
      console.error("[auth] Supabase unreachable", error.message);
      return { error: "Can't reach Supabase right now. Check the project URL and try again.", email };
    }
    // Supabase applies its own sign-in rate limits; surface them clearly.
    const rateLimited = error?.status === 429;
    return {
      error: rateLimited ? "Too many attempts. Wait a few minutes and try again." : INVALID,
      email,
    };
  }

  // Sync the admin flag that RLS relies on (service role; users can't set it).
  if (!(await syncAdminFlag(data.user.id, parsed.data.email))) {
    await supabase.auth.signOut();
    return { error: "Signed in, but the database is not ready. Apply the migrations first.", email };
  }

  redirect(safeNext(parsed.data.next));
}

export async function signOut() {
  if (getDataMode() === "live") {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
