import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getMetaConfig, getTokenEncryptionKey } from "@/lib/env";
import { randomToken, sha256 } from "@/lib/google/oauth";
import { buildMetaAuthUrl } from "@/lib/meta/oauth";
import { createAdminClient } from "@/lib/supabase/admin";

/** Starts Facebook Login (admins only). One login connects the Pages and their Instagram accounts. */
export async function GET(request: NextRequest) {
  const from = request.nextUrl.searchParams.get("from") === "facebook" ? "/facebook" : "/instagram";
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(from)}`, request.url));

  const config = getMetaConfig();
  if (!config || !getTokenEncryptionKey()) {
    return NextResponse.redirect(new URL(`${from}?meta=not_configured`, request.url));
  }

  const state = randomToken();
  // Only the hash is stored: single use, bound to this admin, 10-minute expiry.
  const { error } = await createAdminClient().from("oauth_states").insert({
    state_hash: sha256(state),
    provider: "meta",
    user_id: admin.id,
    redirect_to: from,
  });
  if (error) {
    console.error("[meta] could not start OAuth", error.message);
    return NextResponse.redirect(new URL(`${from}?meta=error`, request.url));
  }
  return NextResponse.redirect(buildMetaAuthUrl(config, state));
}
