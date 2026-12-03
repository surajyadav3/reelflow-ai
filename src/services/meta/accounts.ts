import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, TokenKeyError } from "@/lib/crypto";
import { getMetaConfig } from "@/lib/env";
import { GraphClient, MetaApiError } from "@/lib/meta/graph";
import { REQUIRED_PERMISSIONS, type MetaPage } from "@/lib/meta/oauth";
import { logActivity } from "@/services/activity";
import type { Database, Enums, Tables } from "@/types/database";

type Db = SupabaseClient<Database>;
type Platform = Enums<"platform">;

/** The account must be reconnected; retrying won't help. */
export class MetaReconnectRequired extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetaReconnectRequired";
  }
}

export type SaveResult = {
  facebook: number;
  instagram: number;
  missingPermissions: string[];
  pagesWithoutInstagram: string[];
};

/**
 * Store every Page (and its linked Instagram professional account) the admin
 * granted. Page tokens are encrypted; "Post here" stays as the admin set it for
 * accounts seen before and is on for new ones (automatic posting was chosen).
 */
export async function saveMetaConnection(
  supabase: Db,
  { pages, granted, userId }: { pages: MetaPage[]; granted: string[]; userId: string },
): Promise<SaveResult> {
  const missing = (platform: Platform) => REQUIRED_PERMISSIONS[platform].filter((p) => !granted.includes(p));
  const fbMissing = missing("facebook");
  const igMissing = missing("instagram");

  const { data: existing, error: readError } = await supabase
    .from("social_accounts")
    .select("platform, account_id, publishing_enabled");
  if (readError) throw new Error(`Could not read accounts: ${readError.message}`);
  const known = new Map(existing.map((a) => [`${a.platform}:${a.account_id}`, a.publishing_enabled]));

  const rows: Database["public"]["Tables"]["social_accounts"]["Insert"][] = [];
  for (const page of pages) {
    const token = encryptSecret(page.accessToken);
    const canPost = page.tasks.length === 0 || page.tasks.includes("CREATE_CONTENT") || page.tasks.includes("MANAGE");
    const fbProblem = fbMissing.length
      ? `Missing permissions: ${fbMissing.join(", ")}`
      : canPost
        ? null
        : "Your role on this Page can't create content";
    rows.push({
      platform: "facebook",
      account_id: page.id,
      account_name: page.name,
      username: null,
      profile_picture_url: page.pictureUrl,
      linked_page_id: null,
      encrypted_access_token: token,
      token_expires_at: null,
      scopes: granted,
      connection_status: fbProblem ? "error" : "connected",
      last_error: fbProblem,
      connected_by: userId,
      publishing_enabled: known.get(`facebook:${page.id}`) ?? true,
    });
    if (page.instagram) {
      const igProblem = igMissing.length ? `Missing permissions: ${igMissing.join(", ")}` : null;
      rows.push({
        platform: "instagram",
        account_id: page.instagram.id,
        account_name: page.instagram.name ?? page.instagram.username ?? page.name,
        username: page.instagram.username,
        profile_picture_url: page.instagram.pictureUrl,
        linked_page_id: page.id,
        // Instagram publishing through Facebook Login uses the linked Page's token.
        encrypted_access_token: token,
        token_expires_at: null,
        scopes: granted,
        connection_status: igProblem ? "error" : "connected",
        last_error: igProblem,
        connected_by: userId,
        publishing_enabled: known.get(`instagram:${page.instagram.id}`) ?? true,
      });
    }
  }

  if (rows.length > 0) {
    const { error } = await supabase.from("social_accounts").upsert(rows, { onConflict: "platform,account_id" });
    if (error) throw new Error(`Could not save accounts: ${error.message}`);
  }

  // Accounts no longer granted (Page removed from the login) can't be used.
  const grantedKeys = new Set(rows.map((r) => `${r.platform}:${r.account_id}`));
  const gone = existing.filter((a) => !grantedKeys.has(`${a.platform}:${a.account_id}`));
  for (const account of gone) {
    await supabase
      .from("social_accounts")
      .update({ connection_status: "revoked", last_error: "Not included in the latest Meta login — reconnect to restore" })
      .eq("platform", account.platform)
      .eq("account_id", account.account_id);
  }

  return {
    facebook: rows.filter((r) => r.platform === "facebook").length,
    instagram: rows.filter((r) => r.platform === "instagram").length,
    missingPermissions: [...new Set([...fbMissing, ...igMissing])],
    pagesWithoutInstagram: pages.filter((p) => !p.instagram).map((p) => p.name),
  };
}

export type PublishingAccount = Pick<
  Tables<"social_accounts">,
  "id" | "platform" | "account_id" | "account_name" | "username" | "linked_page_id"
>;

/** A Graph client authorised for one account (Page token), or MetaReconnectRequired. */
export async function getAccountGraph(
  supabase: Db,
  accountId: string,
  signal?: AbortSignal,
): Promise<{ graph: GraphClient; account: PublishingAccount }> {
  const config = getMetaConfig();
  if (!config) throw new MetaReconnectRequired("Meta is awaiting configuration (META_APP_ID / META_APP_SECRET)");
  const { data: row, error } = await supabase.from("social_accounts").select("*").eq("id", accountId).maybeSingle();
  if (error) throw new Error(`Could not load the account: ${error.message}`);
  if (!row) throw new MetaReconnectRequired("This account was disconnected");
  if (row.connection_status !== "connected" || !row.encrypted_access_token) {
    throw new MetaReconnectRequired(row.last_error ?? "Reconnect Instagram & Facebook");
  }
  try {
    const token = decryptSecret(row.encrypted_access_token);
    return { graph: new GraphClient(token, config.version, config.appSecret, signal), account: row };
  } catch (err) {
    if (err instanceof TokenKeyError) {
      await markAccountError(supabase, accountId, err.message);
      throw new MetaReconnectRequired(err.message);
    }
    throw err;
  }
}

/** Token revoked/expired or permission removed: flag every account sharing that Page token. */
export async function handleMetaAuthError(supabase: Db, accountId: string, err: MetaApiError) {
  const status: Enums<"connection_status"> = err.code === 190 ? "expired" : "error";
  await markAccountError(supabase, accountId, `Meta: ${err.message}`, status);
}

export async function markAccountError(
  supabase: Db,
  accountId: string,
  message: string,
  status: Enums<"connection_status"> = "error",
) {
  const { data } = await supabase
    .from("social_accounts")
    .update({ connection_status: status, last_error: message.slice(0, 500) })
    .eq("id", accountId)
    .eq("connection_status", "connected")
    .select("platform, account_name");
  const account = data?.[0];
  if (account) {
    await logActivity(supabase, {
      level: "error",
      event: "meta.connection_error",
      message: `${account.platform === "instagram" ? "Instagram" : "Facebook"} account ${account.account_name} needs attention`,
      metadata: { detail: message.slice(0, 300) },
    });
  }
}
