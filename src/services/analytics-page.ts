import "server-only";
import { requireAdmin } from "@/lib/auth";
import { getDataMode, type DataMode } from "@/lib/env";
import { engagementRate, type PostMetrics } from "@/lib/meta/insights";
import { createClient } from "@/lib/supabase/server";

export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];
export const SORTS = ["views", "reach", "likes", "engagement", "date"] as const;
export type SortKey = (typeof SORTS)[number];

export type AnalyticsPost = {
  id: string;
  platform: "instagram" | "facebook";
  fileName: string;
  driveFileId: string;
  publishedAt: string;
  permalink: string | null;
  metrics: PostMetrics;
  engagement: number | null;
  /** Numbers not fetched yet (new post). */
  pending: boolean;
  recordedAt: string | null;
};

export type AnalyticsData = {
  mode: DataMode;
  range: RangeDays;
  sort: SortKey;
  platform: "all" | "instagram" | "facebook";
  posts: AnalyticsPost[];
  totals: PostMetrics & { posts: number; engagement: number | null };
  lastRefreshedAt: string | null;
  /** Reference time for relative labels. */
  now: number;
};

const METRIC_KEYS = ["views", "reach", "likes", "comments", "shares", "saves"] as const;

/** Sum of the values we have; null when no post has the number (≠ 0). */
function sumMetric(posts: AnalyticsPost[], key: keyof PostMetrics): number | null {
  const values = posts.map((p) => p.metrics[key]).filter((v): v is number => v !== null);
  return values.length ? values.reduce((a, b) => a + b, 0) : null;
}

const byNullsLast = (a: number | null, b: number | null) => (b ?? -1) - (a ?? -1);

export async function getAnalyticsPage(range: RangeDays, sort: SortKey, platform: AnalyticsData["platform"]): Promise<AnalyticsData> {
  const empty = { views: null, reach: null, likes: null, comments: null, shares: null, saves: null, posts: 0, engagement: null };
  if (getDataMode() === "preview") return { mode: "preview", range, sort, platform, posts: [], totals: empty, lastRefreshedAt: null, now: Date.now() };
  await requireAdmin();
  const supabase = await createClient();

  const since = new Date(Date.now() - range * 86_400_000).toISOString();
  let query = supabase
    .from("publications")
    .select("id, platform, published_at, permalink, insights_refreshed_at, reels(file_name, drive_file_id)")
    .eq("status", "published")
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(300);
  if (platform !== "all") query = query.eq("platform", platform);
  const { data: pubs, error } = await query;
  if (error) throw new Error(`Could not load posts: ${error.message}`);

  const ids = pubs.map((p) => p.id);
  const { data: metricRows, error: metricsError } = ids.length
    ? await supabase.from("publication_metrics").select("*").in("publication_id", ids)
    : { data: [], error: null };
  if (metricsError) throw new Error(`Could not load metrics: ${metricsError.message}`);
  const metricsFor = new Map((metricRows ?? []).map((m) => [m.publication_id, m]));

  const posts: AnalyticsPost[] = pubs.map((p) => {
    const m = metricsFor.get(p.id);
    const metrics: PostMetrics = {
      views: m?.views ?? null,
      reach: m?.reach ?? null,
      likes: m?.likes ?? null,
      comments: m?.comments ?? null,
      shares: m?.shares ?? null,
      saves: m?.saves ?? null,
    };
    return {
      id: p.id,
      platform: p.platform,
      fileName: p.reels?.file_name ?? "(deleted file)",
      driveFileId: p.reels?.drive_file_id ?? "",
      publishedAt: p.published_at!,
      permalink: p.permalink,
      metrics,
      engagement: engagementRate(metrics),
      pending: !p.insights_refreshed_at,
      recordedAt: m?.recorded_at ?? null,
    };
  });

  const sorters: Record<SortKey, (a: AnalyticsPost, b: AnalyticsPost) => number> = {
    views: (a, b) => byNullsLast(a.metrics.views, b.metrics.views),
    reach: (a, b) => byNullsLast(a.metrics.reach, b.metrics.reach),
    likes: (a, b) => byNullsLast(a.metrics.likes, b.metrics.likes),
    engagement: (a, b) => byNullsLast(a.engagement, b.engagement),
    date: (a, b) => b.publishedAt.localeCompare(a.publishedAt),
  };
  posts.sort(sorters[sort]);

  const totals = {
    ...(Object.fromEntries(METRIC_KEYS.map((k) => [k, sumMetric(posts, k)])) as PostMetrics),
    posts: posts.length,
    engagement: null as number | null,
  };
  totals.engagement = engagementRate(totals);
  const lastRefreshedAt = posts.map((p) => p.recordedAt).filter((v): v is string => !!v).sort().at(-1) ?? null;

  return { mode: "live", range, sort, platform, posts, totals, lastRefreshedAt, now: Date.now() };
}
