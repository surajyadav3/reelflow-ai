import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { decryptSecret, TokenKeyError } from "@/lib/crypto";
import { getGoogleOAuthConfig } from "@/lib/env";
import { DriveClient } from "@/lib/google/drive";
import { GoogleAuthError, refreshAccessToken, sha256 } from "@/lib/google/oauth";
import { logActivity } from "@/services/activity";
import type { Database, Enums } from "@/types/database";

type Db = SupabaseClient<Database>;

export const driveSettingsSchema = z.object({
  folder_id: z.string().optional(),
  folder_name: z.string().optional(),
  changes_page_token: z.string().optional(),
});
export type DriveSettings = z.infer<typeof driveSettingsSchema>;

export type DriveConnection = {
  id: string;
  accountEmail: string | null;
  status: Enums<"connection_status">;
  settings: DriveSettings;
  lastSyncedAt: string | null;
  lastError: string | null;
};

/** The connection needs the user to reconnect; retrying won't help. */
export class DriveReconnectRequired extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveReconnectRequired";
  }
}

function toConnection(row: Database["public"]["Tables"]["integration_connections"]["Row"]): DriveConnection {
  const parsed = driveSettingsSchema.safeParse(row.settings);
  return {
    id: row.id,
    accountEmail: row.account_email,
    status: row.connection_status,
    settings: parsed.success ? parsed.data : {},
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
  };
}

/** Service-role read (includes nothing secret in the returned shape). */
export async function getDriveConnection(supabase: Db): Promise<DriveConnection | null> {
  const { data, error } = await supabase
    .from("integration_connections")
    .select("*")
    .eq("provider", "google_drive")
    .maybeSingle();
  if (error) throw new Error(`Could not load the Drive connection: ${error.message}`);
  return data ? toConnection(data) : null;
}

// Access tokens live ~1 hour; cache per server instance keyed by the
// refresh token's hash so a reconnect never reuses an old token.
const tokenCache = new Map<string, { accessToken: string; expiresAt: number }>();

/** A Drive client with a fresh access token, or DriveReconnectRequired. */
export async function getDriveClient(supabase: Db, signal?: AbortSignal): Promise<{
  client: DriveClient;
  connection: DriveConnection;
}> {
  const config = getGoogleOAuthConfig();
  if (!config) throw new DriveReconnectRequired("Google OAuth is awaiting configuration");

  const { data: row, error } = await supabase
    .from("integration_connections")
    .select("*")
    .eq("provider", "google_drive")
    .maybeSingle();
  if (error) throw new Error(`Could not load the Drive connection: ${error.message}`);
  if (!row?.encrypted_refresh_token) throw new DriveReconnectRequired("Google Drive is not connected");
  const connection = toConnection(row);
  if (connection.status !== "connected") {
    throw new DriveReconnectRequired(connection.lastError ?? "Google Drive needs to be reconnected");
  }

  const cacheKey = sha256(row.encrypted_refresh_token);
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt - 60_000 > Date.now()) {
    return { client: new DriveClient(cached.accessToken, signal), connection };
  }

  try {
    const refreshToken = decryptSecret(row.encrypted_refresh_token);
    const token = await refreshAccessToken(config, refreshToken, signal);
    tokenCache.clear();
    tokenCache.set(cacheKey, token);
    return { client: new DriveClient(token.accessToken, signal), connection };
  } catch (err) {
    if (err instanceof GoogleAuthError || err instanceof TokenKeyError) {
      const message =
        err instanceof GoogleAuthError && err.code === "invalid_grant"
          ? "Google access was revoked or expired — reconnect Google Drive"
          : err.message;
      await markDriveError(supabase, message, err instanceof GoogleAuthError ? "revoked" : "error");
      throw new DriveReconnectRequired(message);
    }
    throw err;
  }
}

export async function markDriveError(
  supabase: Db,
  message: string,
  status: Enums<"connection_status"> = "error",
) {
  const { data } = await supabase
    .from("integration_connections")
    .update({ connection_status: status, last_error: message.slice(0, 500) })
    .eq("provider", "google_drive")
    .neq("connection_status", status)
    .select("id");
  // Log once per transition, not on every tick.
  if (data && data.length > 0) {
    await logActivity(supabase, {
      level: "error",
      event: "drive.connection_error",
      message: "Google Drive needs attention",
      metadata: { detail: message.slice(0, 300) },
    });
  }
}

export async function updateDriveSettings(supabase: Db, patch: Partial<DriveSettings>) {
  const current = await getDriveConnection(supabase);
  if (!current) throw new Error("Google Drive is not connected");
  const { error } = await supabase
    .from("integration_connections")
    .update({ settings: { ...current.settings, ...patch } })
    .eq("id", current.id);
  if (error) throw new Error(`Could not save Drive settings: ${error.message}`);
}
