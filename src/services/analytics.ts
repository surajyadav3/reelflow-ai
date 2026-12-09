import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MetaApiError, type GraphClient } from "@/lib/meta/graph";
import {
  EMPTY_METRICS,
  fbMetrics,
  hasAnyMetric,
  IG_MEDIA_METRICS,
  igMetrics,
  parseInsightValues,
  type PostMetrics,
} from "@/lib/meta/insights";
import { getAccountGraph, MetaReconnectRequired } from "@/services/meta/accounts";
import type { Database, Json } from "@/types/database";

type Db = SupabaseClient<Database>;

/** Re-read a post's numbers at most this often. */
export const REFRESH_EVERY_HOURS = 12;
/** Posts older than this stop being refreshed (their last numbers are kept). */
export const TRACK_DAYS = 60;

async function igPostMetrics(graph: GraphClient, mediaId: string): Promise<{ metrics: PostMetrics; raw: Json }> {
  const fields = await graph
    .get<{ like_count?: number; comments_count?: number; media_product_type?: string }>(`/${mediaId}`, {
      fields: "like_count,comments_count,media_product_type",
    })
    .catch(() => ({}));
  try {
    const json = await graph.get(`/${mediaId}/insights`, { metric: IG_MEDIA_METRICS.join(",") });
    return { metrics: igMetrics(parseInsightValues(json), fields), raw: json as Json };
  } catch (err) {
    // Unsupported metric / missing instagram_manage_insights: likes and comments still come from the media.
    if (err instanceof MetaApiError && !err.retryable) {
      return { metrics: igMetrics({}, fields), raw: { error: err.message } };
    }
    throw err;
  }
}

async function fbPostMetrics(graph: GraphClient, objectId: string): Promise<{ metrics: PostMetrics; raw: Json }> {
  const object = await graph
    .get(`/${objectId}`, { fields: "likes.summary(true).limit(0),comments.summary(true).limit(0)" })
    .catch(() => null);
  const insights = await graph
    .get(`/${objectId}/video_insights`, { metric: "blue_reels_play_count,post_impressions_unique" })
    .catch(() => null); // photos have no video insights
  return { metrics: fbMetrics(parseInsightValues(insights), object), raw: { object, insights } as Json };
}

/**
 * The analytics.refresh job: newest numbers for published posts, oldest
 * refresh first, inside the job's time budget. Missing numbers stay null.
 */
export async function refreshPostMetrics(supabase: Db, { signal, deadline }: { signal?: AbortSignal; deadline: number }) {
  const due = new Date(Date.now() - REFRESH_EVERY_HOURS * 3_600_000).toISOString();
  const since = new Date(Date.now() - TRACK_DAYS * 86_400_000).toISOString();
  const { data: pubs, error } = await supabase
    .from("publications")
    .select("id, platform, media_id, social_account_id")
    .eq("status", "published")
    .not("media_id", "is", null)
    .gte("published_at", since)
    .or(`insights_refreshed_at.is.null,insights_refreshed_at.lt."${due}"`)
    .order("insights_refreshed_at", { ascending: true, nullsFirst: true })
    .limit(40);
  if (error) throw new Error(`Could not load posts: ${error.message}`);

  const graphs = new Map<string, GraphClient | null>();
  let refreshed = 0;
  for (const pub of pubs ?? []) {
    if (Date.now() > deadline - 6_000) break;
    let graph = graphs.get(pub.social_account_id);
    if (graph === undefined) {
      graph = await getAccountGraph(supabase, pub.social_account_id, signal)
        .then((g) => g.graph)
        .catch((err) => {
          if (err instanceof MetaReconnectRequired) return null;
          throw err;
        });
      graphs.set(pub.social_account_id, graph);
    }
    const now = new Date().toISOString();
    if (!graph) {
      // Account disconnected: stop asking until it's reconnected.
      await supabase.from("publications").update({ insights_refreshed_at: now }).eq("id", pub.id);
      continue;
    }
    let result: { metrics: PostMetrics; raw: Json };
    try {
      result = pub.platform === "instagram" ? await igPostMetrics(graph, pub.media_id!) : await fbPostMetrics(graph, pub.media_id!);
    } catch (err) {
      if (err instanceof MetaApiError && err.retryable) throw err; // rate limit: let the job back off
      result = { metrics: EMPTY_METRICS, raw: { error: err instanceof Error ? err.message : String(err) } };
    }
    if (hasAnyMetric(result.metrics)) {
      await supabase.from("analytics_snapshots").insert({ publication_id: pub.id, ...result.metrics, raw: result.raw });
    }
    await supabase.from("publications").update({ insights_refreshed_at: now }).eq("id", pub.id);
    refreshed++;
  }
  return { refreshed, remaining: Math.max((pubs?.length ?? 0) - refreshed, 0) };
}

/** Whether any published post is due a refresh (checked by the job runner every tick). */
export async function hasPostsDueForMetrics(supabase: Db): Promise<boolean> {
  const due = new Date(Date.now() - REFRESH_EVERY_HOURS * 3_600_000).toISOString();
  const since = new Date(Date.now() - TRACK_DAYS * 86_400_000).toISOString();
  const { count } = await supabase
    .from("publications")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .not("media_id", "is", null)
    .gte("published_at", since)
    .or(`insights_refreshed_at.is.null,insights_refreshed_at.lt."${due}"`);
  return (count ?? 0) > 0;
}
