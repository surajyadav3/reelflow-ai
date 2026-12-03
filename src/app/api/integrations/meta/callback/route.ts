import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { getMetaConfig } from "@/lib/env";
import { sha256 } from "@/lib/google/oauth";
import { MetaApiError } from "@/lib/meta/graph";
import { exchangeForLongLivedToken, fetchPagesAndInstagram } from "@/lib/meta/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { saveMetaConnection } from "@/services/meta/accounts";

/** Facebook redirects here after login. Every outcome lands on /instagram (or /facebook)?meta=<code>. */
export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin) return NextResponse.redirect(new URL("/login?next=%2Finstagram", request.url));

  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  const supabase = createAdminClient();

  // Consume the state first (single use) so the landing page is known.
  const { data: stored } = state
    ? await supabase
        .from("oauth_states")
        .delete()
        .eq("state_hash", sha256(state))
        .select("provider, user_id, redirect_to, expires_at")
        .maybeSingle()
    : { data: null };
  const landing = stored?.redirect_to === "/facebook" ? "/facebook" : "/instagram";
  const back = (code: string, extra?: Record<string, string>) => {
    const url = new URL(landing, request.url);
    url.searchParams.set("meta", code);
    for (const [k, v] of Object.entries(extra ?? {})) url.searchParams.set(k, v);
    return NextResponse.redirect(url);
  };

  const config = getMetaConfig();
  if (!config) return back("not_configured");
  if (params.get("error")) return back(params.get("error_reason") === "user_denied" ? "denied" : "error");
  const code = params.get("code");
  if (
    !code ||
    !stored ||
    stored.provider !== "meta" ||
    stored.user_id !== admin.id ||
    new Date(stored.expires_at).getTime() < Date.now()
  ) {
    return back("expired");
  }

  try {
    const userToken = await exchangeForLongLivedToken(config, code);
    const { pages, granted } = await fetchPagesAndInstagram(config, userToken);
    if (pages.length === 0) return back("no_pages");

    const result = await saveMetaConnection(supabase, { pages, granted, userId: admin.id });
    await logActivity(supabase, {
      level: result.missingPermissions.length ? "warning" : "success",
      event: "meta.connected",
      message: `Meta connected: ${result.instagram} Instagram · ${result.facebook} Facebook`,
      metadata: {
        detail: result.missingPermissions.length
          ? `Missing permissions: ${result.missingPermissions.join(", ")}`
          : `Connected by ${admin.email}`,
      },
    });
    if (result.missingPermissions.length) return back("permissions_missing");
    if (result.instagram === 0) return back("no_instagram");
    return back("connected");
  } catch (err) {
    console.error("[meta] callback failed", err instanceof MetaApiError ? `${err.code}: ${err.message}` : err);
    return back("error");
  }
}
