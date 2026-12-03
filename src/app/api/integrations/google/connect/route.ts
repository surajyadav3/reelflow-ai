import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getGoogleOAuthConfig, getTokenEncryptionKey } from "@/lib/env";
import { buildAuthUrl, randomToken, sha256 } from "@/lib/google/oauth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Starts the Google OAuth flow (admins only). */
export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL("/login?next=%2Freels", request.url));

  const config = getGoogleOAuthConfig();
  if (!config || !getTokenEncryptionKey()) {
    return NextResponse.redirect(new URL("/reels?drive=not_configured", request.url));
  }

  const state = randomToken();
  const codeVerifier = randomToken();
  // Only the state's hash is stored; it is single use, bound to this admin and
  // expires in 10 minutes (table default).
  const { error } = await createAdminClient().from("oauth_states").insert({
    state_hash: sha256(state),
    provider: "google_drive",
    user_id: admin.id,
    code_verifier: codeVerifier,
    redirect_to: "/reels",
  });
  if (error) {
    console.error("[drive] could not start OAuth", error.message);
    return NextResponse.redirect(new URL("/reels?drive=error", request.url));
  }

  return NextResponse.redirect(buildAuthUrl(config, state, codeVerifier));
}
