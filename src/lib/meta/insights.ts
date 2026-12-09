/**
 * Meta insights → metrics — pure (unit tested). null means "the API didn't
 * give this number", which the UI shows as "—" (never as 0).
 *
 * Instagram (media insights, 2025+): views, reach, likes, comments, shares, saved.
 * Facebook Reels: blue_reels_play_count, post_impressions_unique (video_insights)
 * plus likes/comments summaries on the object.
 */

export type PostMetrics = {
  views: number | null;
  reach: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
};

export const EMPTY_METRICS: PostMetrics = { views: null, reach: null, likes: null, comments: null, shares: null, saves: null };

export const IG_MEDIA_METRICS = ["views", "reach", "likes", "comments", "shares", "saved"] as const;

const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** { data: [{ name, values: [{ value }] } | { name, total_value: { value } }] } → name → number */
export function parseInsightValues(json: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const data = (json as { data?: unknown })?.data;
  if (!Array.isArray(data)) return out;
  for (const row of data as Record<string, unknown>[]) {
    if (typeof row?.name !== "string") continue;
    const total = (row.total_value as { value?: unknown } | undefined)?.value;
    const values = Array.isArray(row.values) ? (row.values as { value?: unknown }[]) : [];
    const last = values.length ? values[values.length - 1]?.value : undefined;
    out[row.name] = count(total ?? last);
  }
  return out;
}

export function igMetrics(insights: Record<string, number | null>, fields?: { like_count?: unknown; comments_count?: unknown }): PostMetrics {
  return {
    views: insights.views ?? null,
    reach: insights.reach ?? null,
    likes: insights.likes ?? count(fields?.like_count),
    comments: insights.comments ?? count(fields?.comments_count),
    shares: insights.shares ?? null,
    saves: insights.saved ?? null,
  };
}

/** `likes.summary(true)` / `comments.summary(true)` → total_count */
export function summaryCount(json: unknown, edge: "likes" | "comments"): number | null {
  const summary = (json as Record<string, { summary?: { total_count?: unknown } }> | null)?.[edge]?.summary;
  return count(summary?.total_count);
}

export function fbMetrics(insights: Record<string, number | null>, object: unknown): PostMetrics {
  return {
    views: insights.blue_reels_play_count ?? null,
    reach: insights.post_impressions_unique ?? null,
    likes: summaryCount(object, "likes"),
    comments: summaryCount(object, "comments"),
    shares: null,
    saves: null,
  };
}

export function hasAnyMetric(m: PostMetrics): boolean {
  return Object.values(m).some((v) => v !== null);
}

/** Engagements (likes + comments + shares + saves) per view; null without both. */
export function engagementRate(m: PostMetrics): number | null {
  const parts = [m.likes, m.comments, m.shares, m.saves].filter((v): v is number => v !== null);
  if (!m.views || parts.length === 0) return null;
  return parts.reduce((a, b) => a + b, 0) / m.views;
}
