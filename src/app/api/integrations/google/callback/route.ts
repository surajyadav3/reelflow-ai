import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";
import { getGoogleOAuthConfig } from "@/lib/env";
import { DRIVE_SCOPE, exchangeCode, revokeToken, sha256 } from "@/lib/google/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { driveSettingsSchema } from "@/services/drive/connection";

/** Google redirects here after consent. Every failure lands on /reels?drive=<code>. */
export async function GET(request: NextRequest) {
  const back = (code: string) => NextResponse.redirect(new URL(`/reels?drive=${code}`, request.url));

  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL("/login?next=%2Freels", request.url));
  const config = getGoogleOAuthConfig();
  if (!config) return back("not_configured");

  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  const code = params.get("code");
  if (params.get("error")) return back(params.get("error") === "access_denied" ? "denied" : "error");
  if (!state || !code) return back("error");

  const supabase = createAdminClient();
  // Consume the state (single use) and check it belongs to this admin.
  const { data: stored } = await supabase
    .from("oauth_states")
    .delete()
    .eq("state_hash", sha256(state))
    .select("provider, user_id, code_verifier, expires_at")
    .maybeSingle();
  if (
    !stored ||
    stored.provider !== "google_drive" ||
    stored.user_id !== admin.id ||
    !stored.code_verifier ||
    new Date(stored.expires_at).getTime() < Date.now()
  ) {
    return back("expired");
  }

  let grant;
  try {
    grant = await exchangeCode(config, code, stored.code_verifier);
  } catch (err) {
    console.error("[drive] code exchange failed", err instanceof Error ? err.message : err);
    return back("error");
  }
  // Google's consent screen lets users untick individual permissions.
  if (!grant.scopes.includes(DRIVE_SCOPE)) {
    await revokeToken(grant.refreshToken);
    return back("scope_missing");
  }

  const { data: existing } = await supabase
    .from("integration_connections")
    .select("account_email, settings")
    .eq("provider", "google_drive")
    .maybeSingle();
  // Same Google account: keep the chosen folder. Different account: start over.
  const sameAccount = existing?.account_email && existing.account_email === grant.email;
  const settings = sameAccount ? driveSettingsSchema.parse(existing.settings ?? {}) : {};

  const { error } = await supabase.from("integration_connections").upsert(
    {
      provider: "google_drive",
      account_email: grant.email,
      encrypted_refresh_token: encryptSecret(grant.refreshToken),
      scopes: grant.scopes,
      settings,
      connection_status: "connected",
      last_error: null,
      connected_by: admin.id,
    },
    { onConflict: "provider" },
  );
  if (error) {
    console.error("[drive] could not save connection", error.message);
    return back("error");
  }

  await logActivity(supabase, {
    level: "success",
    event: "drive.connected",
    message: "Google Drive connected",
    metadata: { detail: grant.email ?? "Google account" },
  });
  return back("connected");
}
