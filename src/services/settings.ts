import "server-only";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatRelative } from "@/lib/time";
import type { Platform } from "@/types/domain";

export type AutomationSettings = {
  requireApproval: boolean;
  matchConfidenceThreshold: number;
  defaultPlatforms: Platform[];
  timezone: string;
  publishingPaused: boolean;
  captionTemplate: string;
  defaultHashtags: string[];
  postSpacingMinutes: number;
  captionGuidelines: string;
  bestTimePosting: boolean;
};

export type JobRunnerHealth = {
  lastTickAt: string | null;
  lastTickLabel: string;
  /** No tick for > 3 minutes. */
  stale: boolean;
  counts: { queued: number; running: number; failed: number };
  recent: {
    id: number;
    type: string;
    status: "queued" | "running" | "completed" | "failed";
    attempts: number;
    lastError: string | null;
    when: string;
  }[];
};

export async function getAutomationSettings(): Promise<AutomationSettings> {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("app_settings")
    .select(
      "require_approval, match_confidence_threshold, default_platforms, timezone, publishing_paused, caption_template, default_hashtags, post_spacing_minutes, caption_guidelines, best_time_posting",
    )
    .single();
  if (error) throw new Error(`Settings query failed: ${error.message}`);
  return {
    requireApproval: data.require_approval,
    matchConfidenceThreshold: Number(data.match_confidence_threshold),
    defaultPlatforms: data.default_platforms,
    timezone: data.timezone,
    publishingPaused: data.publishing_paused,
    captionTemplate: data.caption_template,
    defaultHashtags: data.default_hashtags,
    postSpacingMinutes: data.post_spacing_minutes,
    captionGuidelines: data.caption_guidelines,
    bestTimePosting: data.best_time_posting,
  };
}

/** Jobs are service-role only, so read them with the admin client after the admin check. */
export async function getJobRunnerHealth(): Promise<JobRunnerHealth> {
  await requireAdmin();
  const supabase = createAdminClient();
  const count = (status: "queued" | "running" | "failed") =>
    supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", status);

  const [tick, queued, running, failed, recent] = await Promise.all([
    supabase.from("app_settings").select("last_tick_at").single(),
    count("queued"),
    count("running"),
    count("failed"),
    supabase
      .from("jobs")
      .select("id, type, status, attempts, last_error, updated_at")
      .order("updated_at", { ascending: false })
      .limit(5),
  ]);
  for (const res of [tick, queued, running, failed, recent]) {
    if (res.error) throw new Error(`Job health query failed: ${res.error.message}`);
  }

  const now = Date.now();
  const lastTickAt = tick.data?.last_tick_at ?? null;
  return {
    lastTickAt,
    lastTickLabel: lastTickAt ? formatRelative(lastTickAt, now) : "never",
    stale: !lastTickAt || now - new Date(lastTickAt).getTime() > 3 * 60_000,
    counts: { queued: queued.count ?? 0, running: running.count ?? 0, failed: failed.count ?? 0 },
    recent: (recent.data ?? []).map((j) => ({
      id: j.id,
      type: j.type,
      status: j.status,
      attempts: j.attempts,
      lastError: j.last_error,
      when: formatRelative(j.updated_at, now),
    })),
  };
}
