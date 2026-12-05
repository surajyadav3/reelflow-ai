import "server-only";
import type { MetaConfig } from "@/lib/env";
import { graphAppGet, GraphClient } from "@/lib/meta/graph";

/**
 * Facebook Login (for Business) → long-lived user token → Page tokens.
 * Docs (checked 2026-12-02): facebook-login-for-business, access-tokens/get-long-lived,
 * instagram-platform/content-publishing, video-api/guides/reels-publishing.
 */
export const META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  // Optional: when followers are online, for best-time posting.
  "instagram_manage_insights",
  "business_management",
];

/** Permissions publishing can't work without. */
export const REQUIRED_PERMISSIONS = {
  facebook: ["pages_show_list", "pages_read_engagement", "pages_manage_posts"],
  instagram: ["instagram_basic", "instagram_content_publish", "pages_read_engagement"],
} as const;

export function buildMetaAuthUrl(config: MetaConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.appId,
    redirect_uri: config.redirectUri,
    state,
    response_type: "code",
  });
  // Business apps: a Login configuration replaces scopes (Meta's recommendation).
  if (config.configId) params.set("config_id", config.configId);
  else params.set("scope", META_SCOPES.join(","));
  return `https://www.facebook.com/${config.version}/dialog/oauth?${params}`;
}

/** code → short-lived user token → long-lived (~60 day) user token. */
export async function exchangeForLongLivedToken(config: MetaConfig, code: string): Promise<string> {
  const short = await graphAppGet<{ access_token: string }>(config.version, "/oauth/access_token", {
    client_id: config.appId,
    client_secret: config.appSecret,
    redirect_uri: config.redirectUri,
    code,
  });
  const long = await graphAppGet<{ access_token: string }>(config.version, "/oauth/access_token", {
    grant_type: "fb_exchange_token",
    client_id: config.appId,
    client_secret: config.appSecret,
    fb_exchange_token: short.access_token,
  });
  return long.access_token;
}

export type MetaPage = {
  id: string;
  name: string;
  /** Long-lived Page token (no fixed expiry when derived from a long-lived user token). */
  accessToken: string;
  tasks: string[];
  pictureUrl: string | null;
  instagram: { id: string; username: string | null; name: string | null; pictureUrl: string | null } | null;
};

type PagesResponse = {
  data: {
    id: string;
    name: string;
    access_token: string;
    tasks?: string[];
    picture?: { data?: { url?: string } };
    instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string };
  }[];
  paging?: { next?: string; cursors?: { after?: string } };
};

export async function fetchPagesAndInstagram(config: MetaConfig, userToken: string): Promise<{
  pages: MetaPage[];
  granted: string[];
}> {
  const graph = new GraphClient(userToken, config.version, config.appSecret);
  const pages: MetaPage[] = [];
  let after: string | undefined;
  do {
    const res: PagesResponse = await graph.get("/me/accounts", {
      fields: "id,name,access_token,tasks,picture{url},instagram_business_account{id,username,name,profile_picture_url}",
      limit: 100,
      after,
    });
    for (const p of res.data) {
      pages.push({
        id: p.id,
        name: p.name,
        accessToken: p.access_token,
        tasks: p.tasks ?? [],
        pictureUrl: p.picture?.data?.url ?? null,
        instagram: p.instagram_business_account
          ? {
              id: p.instagram_business_account.id,
              username: p.instagram_business_account.username ?? null,
              name: p.instagram_business_account.name ?? null,
              pictureUrl: p.instagram_business_account.profile_picture_url ?? null,
            }
          : null,
      });
    }
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
  } while (after);

  const perms = await graph.get<{ data: { permission: string; status: string }[] }>("/me/permissions");
  const granted = perms.data.filter((p) => p.status === "granted").map((p) => p.permission);
  return { pages, granted };
}
