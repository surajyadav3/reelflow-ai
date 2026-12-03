import "server-only";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getDataMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { formatRelative, formatShortDay } from "@/lib/time";
import { sampleOverview } from "@/mocks/overview";
import { REEL_STATUSES, type Platform } from "@/types/domain";
import type { ActivityItem, ApprovalItem, OverviewData } from "@/types/overview";

/** Shape returned by public.get_overview_stats() — validated, not trusted. */
const statsSchema = z.object({
  total_videos: z.number(),
  awaiting_processing: z.number(),
  products_identified: z.number(),
  awaiting_approval: z.number(),
  scheduled: z.number(),
  published_instagram: z.number(),
  published_facebook: z.number(),
  failed_posts: z.number(),
  last_7_days: z.object({
    total_videos: z.number(),
    published_instagram: z.number(),
    published_facebook: z.number(),
    failed_posts: z.number(),
  }),
  pipeline: z.record(z.string(), z.number()),
  published_by_day: z.array(z.object({ day: z.string(), instagram: z.number(), facebook: z.number() })),
});

const metadataDetail = z.object({ detail: z.string() }).partial();

/**
 * Everything the Overview needs. Preview mode returns labelled sample data;
 * live mode queries Supabase as the signed-in admin (RLS enforced).
 */
export async function getOverviewData(): Promise<OverviewData> {
  if (getDataMode() !== "live") return sampleOverview;

  await requireAdmin();
  const supabase = await createClient();

  const [statsRes, activityRes, approvalsRes, settingsRes] = await Promise.all([
    supabase.rpc("get_overview_stats"),
    supabase
      .from("activity_log")
      .select("id, level, event, message, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(6),
    supabase
      .from("reels")
      .select(
        "id, file_name, duration_ms, product_confidence, manual_product_name, products(product_name, product_websites(name)), publications(platform, status), generated_content(instagram_caption, is_selected)",
      )
      .eq("status", "awaiting_approval")
      .eq("generated_content.is_selected", true)
      .order("created_at", { ascending: true })
      .limit(5),
    supabase.from("app_settings").select("match_confidence_threshold, default_platforms").single(),
  ]);

  for (const res of [statsRes, activityRes, approvalsRes, settingsRes]) {
    if (res.error) throw new Error(`Overview query failed: ${res.error.message}`);
  }

  const stats = statsSchema.parse(statsRes.data);
  const settings = settingsRes.data!;
  const now = Date.now();

  const activity: ActivityItem[] = (activityRes.data ?? []).map((row) => {
    const meta = metadataDetail.safeParse(row.metadata);
    return {
      id: String(row.id),
      level: row.level,
      event: row.event,
      title: row.message,
      detail: meta.success ? meta.data.detail : undefined,
      when: formatRelative(row.created_at, now),
      at: row.created_at,
    };
  });

  const approvals: ApprovalItem[] = (approvalsRes.data ?? []).map((reel) => {
    const planned = [
      ...new Set(
        reel.publications.filter((p) => p.status !== "cancelled").map((p) => p.platform),
      ),
    ] as Platform[];
    return {
      id: reel.id,
      fileName: reel.file_name,
      productName: reel.products?.product_name ?? reel.manual_product_name ?? "Unidentified product",
      website: reel.products?.product_websites?.name ?? null,
      confidence: reel.product_confidence,
      platforms: planned.length > 0 ? planned : settings.default_platforms,
      captionPreview: reel.generated_content[0]?.instagram_caption ?? null,
      durationSeconds: reel.duration_ms === null ? null : Math.round(reel.duration_ms / 1000),
    };
  });

  return {
    mode: "live",
    confidenceThreshold: Number(settings.match_confidence_threshold),
    kpis: {
      totalVideos: stats.total_videos,
      awaitingProcessing: stats.awaiting_processing,
      productsIdentified: stats.products_identified,
      awaitingApproval: stats.awaiting_approval,
      scheduled: stats.scheduled,
      publishedInstagram: stats.published_instagram,
      publishedFacebook: stats.published_facebook,
      failedPosts: stats.failed_posts,
    },
    recent: {
      totalVideos: stats.last_7_days.total_videos,
      publishedInstagram: stats.last_7_days.published_instagram,
      publishedFacebook: stats.last_7_days.published_facebook,
      failedPosts: stats.last_7_days.failed_posts,
    },
    pipeline: REEL_STATUSES.map((status) => ({ status, count: stats.pipeline[status] ?? 0 })),
    publishing: stats.published_by_day.map((d) => ({ ...d, day: formatShortDay(d.day) })),
    activity,
    approvals,
  };
}
