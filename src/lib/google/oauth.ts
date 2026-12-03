import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { GoogleOAuthConfig } from "@/lib/env";

/**
 * Google OAuth 2.0 (web server flow + PKCE), per
 * https://developers.google.com/identity/protocols/oauth2/web-server
 * drive.readonly: list the watched folder, read metadata, stream videos to Meta.
 */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const SCOPES = ["openid", "email", DRIVE_SCOPE];

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/** OAuth error the user must fix by reconnecting (revoked, expired, wrong client). */
export class GoogleAuthError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "GoogleAuthError";
  }
}

export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export function buildAuthUrl(config: GoogleOAuthConfig, state: string, codeVerifier: string): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline", // refresh token for background jobs
    prompt: "consent", // always return a refresh token, even on reconnect
    include_granted_scopes: "true",
    state,
    code_challenge: pkceChallenge(codeVerifier),
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${params}`;
}

type TokenResponse = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

async function postToken(body: Record<string, string>, signal?: AbortSignal): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal,
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok || json.error) {
    const code = json.error ?? `http_${res.status}`;
    const message = json.error_description ?? code;
    // invalid_grant = refresh token revoked/expired; invalid_client = wrong credentials.
    if (code === "invalid_grant" || code === "invalid_client" || code === "unauthorized_client") {
      throw new GoogleAuthError(message, code);
    }
    throw new Error(`Google token endpoint: ${message}`);
  }
  return json;
}

export type GoogleGrant = {
  refreshToken: string;
  scopes: string[];
  email: string | null;
};

export async function exchangeCode(
  config: GoogleOAuthConfig,
  code: string,
  codeVerifier: string,
): Promise<GoogleGrant> {
  const json = await postToken({
    code,
    code_verifier: codeVerifier,
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    grant_type: "authorization_code",
  });
  if (!json.refresh_token) {
    throw new GoogleAuthError("Google did not return a refresh token", "no_refresh_token");
  }
  return {
    refreshToken: json.refresh_token,
    scopes: json.scope.split(" ").filter(Boolean),
    email: emailFromIdToken(json.id_token),
  };
}

export async function refreshAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
  signal?: AbortSignal,
): Promise<{ accessToken: string; expiresAt: number }> {
  const json = await postToken(
    {
      refresh_token: refreshToken,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
    },
    signal,
  );
  return { accessToken: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
}

/** Best effort: the connection is removed locally either way. */
export async function revokeToken(token: string): Promise<void> {
  await fetch(REVOKE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    cache: "no-store",
  }).catch(() => undefined);
}

/**
 * The ID token came straight from Google's token endpoint over TLS, so per
 * OpenID Connect its signature need not be re-verified to read the email.
 */
function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  } catch {
    return null;
  }
}
