/**
 * Environment access in one place. Safe to import from the proxy, server
 * components, route handlers and server actions (no Node-only APIs).
 * Never import from client components — secrets live here.
 */

function read(name: string): string | null {
  const value = process.env[name];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

export type SupabasePublicConfig = { url: string; publishableKey: string };

/** URL + publishable key: enough for user-scoped (RLS) clients. */
export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = read("NEXT_PUBLIC_SUPABASE_URL");
  const publishableKey = read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  return url && publishableKey ? { url, publishableKey } : null;
}

/** Server-only secret key (bypasses RLS). */
export function getSupabaseSecretKey(): string | null {
  return read("SUPABASE_SECRET_KEY");
}

/**
 * "live" when Supabase is fully configured; otherwise "preview" — the UI runs
 * on clearly-labelled sample data and nothing is persisted.
 */
export type DataMode = "live" | "preview";

export function getDataMode(): DataMode {
  return getSupabasePublicConfig() && getSupabaseSecretKey() ? "live" : "preview";
}

/** Lower-cased admin allowlist from ADMIN_EMAILS (comma or whitespace separated). */
export function getAdminEmails(): Set<string> {
  return new Set(
    (read("ADMIN_EMAILS") ?? "")
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && getAdminEmails().has(email.trim().toLowerCase());
}

export function getCronSecret(): string | null {
  return read("CRON_SECRET");
}

/** Preview mode is only allowed outside production builds. */
export function isPreviewAllowed(): boolean {
  return process.env.NODE_ENV !== "production";
}

/** Public base URL of this app (OAuth redirect URIs, cron target). */
export function getAppUrl(): string {
  return (read("NEXT_PUBLIC_APP_URL") ?? "http://localhost:3000").replace(/\/+$/, "");
}

export type GoogleOAuthConfig = { clientId: string; clientSecret: string; redirectUri: string };

/** Google OAuth client for Drive, or null while awaiting configuration. */
export function getGoogleOAuthConfig(): GoogleOAuthConfig | null {
  const clientId = read("GOOGLE_CLIENT_ID");
  const clientSecret = read("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: `${getAppUrl()}/api/integrations/google/callback` };
}

/** 32-byte key (base64 or hex) used to encrypt stored OAuth tokens. */
export function getTokenEncryptionKey(): string | null {
  return read("TOKEN_ENCRYPTION_KEY");
}

export type MetaConfig = {
  appId: string;
  appSecret: string;
  /** Graph API version, e.g. v27.0 */
  version: string;
  /** Facebook Login for Business configuration (recommended over scopes). */
  configId: string | null;
  redirectUri: string;
};

/** Meta app credentials, or null while awaiting configuration. */
export function getMetaConfig(): MetaConfig | null {
  const appId = read("META_APP_ID");
  const appSecret = read("META_APP_SECRET");
  if (!appId || !appSecret) return null;
  const version = read("META_GRAPH_API_VERSION") ?? "v27.0";
  return {
    appId,
    appSecret,
    version: version.startsWith("v") ? version : `v${version}`,
    configId: read("META_LOGIN_CONFIG_ID"),
    redirectUri: `${getAppUrl()}/api/integrations/meta/callback`,
  };
}

/** Meta downloads media from our URL, so it must be publicly reachable over HTTPS. */
export function isPublicAppUrl(): boolean {
  const url = getAppUrl();
  return url.startsWith("https://") && !/\/\/(localhost|127\.|\[::1\])/.test(url);
}

export type GeminiConfig = { apiKey: string; model: string; fallbackModel: string };

/**
 * Gemini (free tier) for captions. Models checked 2026-12-03: gemini-3.8-flash and
 * gemini-3.5-flash-lite are stable and free. OpenAI isn't wired up yet.
 */
export function getGeminiConfig(): GeminiConfig | null {
  if ((read("AI_PROVIDER") ?? "gemini").toLowerCase() !== "gemini") return null;
  const apiKey = read("GEMINI_API_KEY");
  if (!apiKey) return null;
  return {
    apiKey,
    model: read("GEMINI_MODEL") ?? "gemini-3.8-flash",
    fallbackModel: read("GEMINI_FALLBACK_MODEL") ?? "gemini-3.5-flash-lite",
  };
}
