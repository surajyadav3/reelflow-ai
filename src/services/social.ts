import "server-only";
import { requireAdmin } from "@/lib/auth";
import { getDataMode, getMetaConfig, getTokenEncryptionKey, isPublicAppUrl, type DataMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import type { Enums } from "@/types/database";

type Platform = Enums<"platform">;

export type SocialAccountView = {
  id: string;
  name: string;
  username: string | null;
  pictureUrl: string | null;
  status: Enums<"connection_status">;
  lastError: string | null;
  publishingEnabled: boolean;
  linkedPageName: string | null;
  connectedAt: string;
};

export type PublicationView = {
  id: string;
  reelId: string;
  fileName: string;
  mediaKind: "video" | "image";
  accountName: string;
  status: Enums<"publication_status">;
  scheduledAt: string | null;
  publishedAt: string | null;
  permalink: string | null;
  lastError: string | null;
  updatedAt: string;
};

export type SocialPageData = {
  mode: DataMode;
  platform: Platform;
  /** Meta app credentials present on the server (values never leave it). */
  configured: boolean;
  missingEnv: string[];
  /** Meta must be able to download files from this app. */
  publicUrl: boolean;
  accounts: SocialAccountView[];
  publications: PublicationView[];
  now: number;
};

export async function getSocialPageData(platform: Platform): Promise<SocialPageData> {
  const missingEnv = [
    ...(getMetaConfig() ? [] : ["META_APP_ID", "META_APP_SECRET"]),
    ...(getTokenEncryptionKey() ? [] : ["TOKEN_ENCRYPTION_KEY"]),
  ];
  const base = {
    mode: getDataMode(),
    platform,
    configured: missingEnv.length === 0,
    missingEnv,
    publicUrl: isPublicAppUrl(),
    now: Date.now(),
  };
  if (base.mode === "preview") return { ...base, accounts: [], publications: [] };

  await requireAdmin();
  const supabase = await createClient();
  const [accounts, pages, pubs] = await Promise.all([
    supabase
      .from("social_accounts")
      .select("id, account_id, account_name, username, profile_picture_url, connection_status, last_error, publishing_enabled, linked_page_id, created_at")
      .eq("platform", platform)
      .order("account_name"),
    supabase.from("social_accounts").select("account_id, account_name").eq("platform", "facebook"),
    supabase
      .from("publications")
      .select("id, reel_id, status, scheduled_at, published_at, permalink, last_error, updated_at, reels(file_name, media_kind), social_accounts(account_name)")
      .eq("platform", platform)
      .neq("status", "cancelled")
      .order("updated_at", { ascending: false })
      .limit(25),
  ]);
  if (accounts.error) throw new Error(`Accounts query failed: ${accounts.error.message}`);
  if (pubs.error) throw new Error(`Publications query failed: ${pubs.error.message}`);
  const pageNames = new Map((pages.data ?? []).map((p) => [p.account_id, p.account_name]));

  return {
    ...base,
    accounts: accounts.data.map((a) => ({
      id: a.id,
      name: a.account_name,
      username: a.username,
      pictureUrl: a.profile_picture_url,
      status: a.connection_status,
      lastError: a.last_error,
      publishingEnabled: a.publishing_enabled,
      linkedPageName: a.linked_page_id ? (pageNames.get(a.linked_page_id) ?? null) : null,
      connectedAt: a.created_at,
    })),
    publications: pubs.data.map((p) => ({
      id: p.id,
      reelId: p.reel_id,
      fileName: p.reels?.file_name ?? "Deleted file",
      mediaKind: p.reels?.media_kind === "image" ? "image" : "video",
      accountName: p.social_accounts?.account_name ?? "",
      status: p.status,
      scheduledAt: p.scheduled_at,
      publishedAt: p.published_at,
      permalink: p.permalink,
      lastError: p.last_error,
      updatedAt: p.updated_at,
    })),
  };
}
