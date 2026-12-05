import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig, isAdminEmail, isPreviewAllowed } from "@/lib/env";
import { updateSession } from "@/lib/supabase/proxy";

const LOGIN_PATH = "/login";
/** One-time link handler: must work before the visitor has a session. */
const AUTH_CONFIRM_PATH = "/auth/confirm";
/** Public pages (landing, privacy policy, terms): open to everyone, signed in or not. */
const PUBLIC_PATHS = new Set(["/", "/privacy", "/terms"]);

/**
 * Route protection. Every dashboard route requires a signed-in admin
 * (ADMIN_EMAILS). This is the first line of defence; server code re-checks
 * with requireAdmin() and the database enforces RLS.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isLogin = pathname === LOGIN_PATH;
  const config = getSupabasePublicConfig();
  if (pathname === AUTH_CONFIRM_PATH || PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  // Preview mode (no Supabase yet): open in development, locked in production.
  if (!config) {
    if (isPreviewAllowed() || isLogin) return NextResponse.next();
    return NextResponse.redirect(new URL(LOGIN_PATH, request.url));
  }

  const session = await updateSession(request, config);
  const { user } = session;

  // Server Action calls (POST with a Next-Action header) expect an RSC payload.
  // A plain proxy redirect makes the client throw "An unexpected response was
  // received from the server" (e.g. clicking Sign out after the session
  // expired). Let them through: every action re-checks with requireAdmin(),
  // whose redirect() Next.js turns into a proper client-side navigation.
  if (request.headers.has("next-action") && (!user || !isAdminEmail(user.email))) {
    const response = session.response;
    if (user) {
      for (const cookie of request.cookies.getAll()) {
        if (cookie.name.startsWith("sb-")) response.cookies.delete(cookie.name);
      }
    }
    return response;
  }

  if (!user) {
    if (isLogin) return session.response;
    const url = new URL(LOGIN_PATH, request.url);
    if (pathname !== "/dashboard") {
      url.searchParams.set("next", `${pathname}${search}`);
    }
    return redirectWithCookies(url, session.response);
  }

  // Signed in but not on the allowlist (or removed from it): end the session.
  if (!isAdminEmail(user.email)) {
    if (isLogin) return session.response;
    const url = new URL(LOGIN_PATH, request.url);
    url.searchParams.set("error", "not_authorized");
    const response = redirectWithCookies(url, session.response);
    for (const cookie of request.cookies.getAll()) {
      if (cookie.name.startsWith("sb-")) response.cookies.delete(cookie.name);
    }
    return response;
  }

  if (isLogin) return redirectWithCookies(new URL("/dashboard", request.url), session.response);

  return session.response;
}

/** Redirect while keeping any refreshed auth cookies and no-cache headers. */
function redirectWithCookies(url: URL, from: NextResponse) {
  const response = NextResponse.redirect(url);
  for (const cookie of from.cookies.getAll()) response.cookies.set(cookie);
  const cacheControl = from.headers.get("Cache-Control");
  if (cacheControl) response.headers.set("Cache-Control", cacheControl);
  return response;
}

export const config = {
  matcher: [
    // Everything except static assets and API routes (which authenticate themselves).
    "/((?!api/|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
