import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReelValidation } from "@/lib/drive/types";
import { renderCaption } from "@/lib/publishing/caption";
import { getGeminiConfig } from "@/lib/env";
import { combineAudiences, defaultPeakHoursUtc, nextBestSlot, peakHours } from "@/lib/publishing/best-time";
import { deriveReelStatus, nextSlot, planTargets, type Platform } from "@/lib/publishing/plan";
import { logActivity } from "@/services/activity";
import { enqueueJob } from "@/services/jobs/enqueue";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;

export type PublishingSettings = {
  requireApproval: boolean;
  paused: boolean;
  captionTemplate: string;
  hashtags: string[];
  defaultPlatforms: Platform[];
  spacingMinutes: number;
  bestTime: boolean;
  timezone: string;
};

export async function getPublishingSettings(supabase: Db): Promise<PublishingSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select(
      "require_approval, publishing_paused, caption_template, default_hashtags, default_platforms, post_spacing_minutes, best_time_posting, timezone",
    )
    .single();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return {
    requireApproval: data.require_approval,
    paused: data.publishing_paused,
    captionTemplate: data.caption_template,
    hashtags: data.default_hashtags,
    defaultPlatforms: data.default_platforms,
    spacingMinutes: data.post_spacing_minutes,
    bestTime: data.best_time_posting,
    timezone: data.timezone,
  };
}

/**
 * The UTC hours posts may go out in: when followers are most online (Instagram
 * insights), else default prime time in the app's timezone. Empty = any time.
 */
export async function getPeakHours(
  supabase: Db,
  settings: Pick<PublishingSettings, "bestTime" | "timezone">,
  now = new Date(),
): Promise<{ hours: number[]; source: "audience" | "default" | "off" }> {
  if (!settings.bestTime) return { hours: [], source: "off" };
  const { data } = await supabase
    .from("social_accounts")
    .select("audience_hours")
    .eq("platform", "instagram")
    .eq("connection_status", "connected");
  const combined = combineAudiences((data ?? []).map((a) => a.audience_hours as number[] | null));
  if (combined) return { hours: peakHours(combined), source: "audience" };
  return { hours: defaultPeakHoursUtc(settings.timezone, now), source: "default" };
}

/** Spacing first, then the next good hour. */
function slotAfter(last: Date | null, settings: PublishingSettings, peaks: number[], now: Date): Date {
  return nextBestSlot(nextSlot(last, settings.spacingMinutes, now), peaks);
}

/** Latest slot already taken by a scheduled, in-flight or published post. */
async function lastSlot(supabase: Db): Promise<Date | null> {
  const { data } = await supabase
    .from("publications")
    .select("scheduled_at")
    .in("status", ["scheduled", "publishing", "published"])
    .not("scheduled_at", "is", null)
    .order("scheduled_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.scheduled_at ? new Date(data.scheduled_at) : null;
}

const jobKey = (publicationId: string) => `publish:${publicationId}`;

async function enqueuePublish(publicationId: string, runAt: Date) {
  await enqueueJob("publish.run", { publicationId }, { runAt, dedupeKey: jobKey(publicationId), maxAttempts: 5 });
}

/** Keep the Reel's status in step with its publications. */
export async function syncReelStatus(supabase: Db, reelId: string) {
  const { data: pubs } = await supabase
    .from("publications")
    .select("platform, status, last_error")
    .eq("reel_id", reelId);
  const derived = deriveReelStatus((pubs ?? []).map((p) => ({ platform: p.platform, status: p.status, lastError: p.last_error })));
  if (!derived.status) return;
  await supabase.from("reels").update({ status: derived.status, status_detail: derived.detail }).eq("id", reelId);
}

/**
 * Turn newly detected, checked files into publications: drafts when approval is
 * required, otherwise scheduled posts in spaced slots. Runs every tick as the
 * publish.plan job; the unique index stops a file being planned twice.
 */
export async function planNewReels(supabase: Db, { now = new Date(), limit = 10 } = {}) {
  const { data: accounts, error: accountsError } = await supabase
    .from("social_accounts")
    .select("id, platform, publishing_enabled, connection_status");
  if (accountsError) throw new Error(`Could not load accounts: ${accountsError.message}`);
  const targets = accounts.map((a) => ({
    id: a.id,
    platform: a.platform,
    publishingEnabled: a.publishing_enabled,
    connected: a.connection_status === "connected",
  }));
  if (!targets.some((t) => t.connected && t.publishingEnabled)) return { planned: 0 };

  const { data: reels, error } = await supabase
    .from("reels")
    .select("id, file_name, validation, status")
    .in("status", ["uploaded", "content_generated"])
    .is("drive_removed_at", null)
    .in("validation->>status", ["ok", "issues"])
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`Could not load new reels: ${error.message}`);
  if (reels.length === 0) return { planned: 0 };

  const settings = await getPublishingSettings(supabase);
  const { hours: peaks } = await getPeakHours(supabase, settings, now);
  const aiOn = !!getGeminiConfig();
  const { data: contents } = await supabase
    .from("generated_content")
    .select("reel_id, instagram_caption, facebook_caption")
    .in("reel_id", reels.map((r) => r.id))
    .eq("is_selected", true);
  const captionsFor = new Map((contents ?? []).map((c) => [c.reel_id, c]));
  let slot = await lastSlot(supabase);
  let planned = 0;
  let captioning = 0;

  for (const reel of reels) {
    const plan = planTargets(reel.validation as ReelValidation | null, targets, settings.defaultPlatforms);
    if (plan.kind === "wait") continue;
    if (plan.kind === "none") {
      await supabase.from("reels").update({ status: "failed", status_detail: `Not posted — ${plan.reason}`.slice(0, 500) }).eq("id", reel.id);
      await logActivity(supabase, {
        level: "warning",
        event: "publish.skipped",
        message: `Not posted: ${reel.file_name}`,
        reel_id: reel.id,
        metadata: { detail: plan.reason.slice(0, 300) },
      });
      continue;
    }

    // AI captions first (Gemini watches the file); the template is the fallback.
    if (aiOn && reel.status === "uploaded") {
      if (captioning < 5) {
        await enqueueJob("content.generate", { reelId: reel.id }, { dedupeKey: `content:${reel.id}`, maxAttempts: 3 });
        captioning++;
      }
      continue;
    }

    const ai = captionsFor.get(reel.id);
    const template = renderCaption(settings.captionTemplate, { fileName: reel.file_name }, settings.hashtags);
    const captionFor = (platform: Platform) =>
      (platform === "instagram" ? ai?.instagram_caption : ai?.facebook_caption) ?? template;
    const at = settings.requireApproval ? null : slotAfter(slot, settings, peaks, now);
    const { data: inserted, error: insertError } = await supabase
      .from("publications")
      .insert(
        plan.targets.map((t) => ({
          reel_id: reel.id,
          social_account_id: t.accountId,
          platform: t.platform,
          caption: captionFor(t.platform),
          status: at ? ("scheduled" as const) : ("draft" as const),
          scheduled_at: at?.toISOString() ?? null,
        })),
      )
      .select("id");
    if (insertError) {
      // 23505: already planned (one live publication per Reel per account).
      if (insertError.code !== "23505") console.error("[publish] could not plan", reel.id, insertError.message);
      continue;
    }
    if (at) {
      slot = at;
      for (const p of inserted ?? []) await enqueuePublish(p.id, at);
    }
    await supabase
      .from("reels")
      .update({
        status: at ? "scheduled" : "awaiting_approval",
        status_detail: plan.skipped.length ? `Skipped ${plan.skipped.join(" · ")}`.slice(0, 500) : null,
      })
      .eq("id", reel.id);
    planned++;
  }

  if (planned > 0) {
    await logActivity(supabase, {
      level: "info",
      event: settings.requireApproval ? "publish.awaiting_approval" : "publish.scheduled",
      message: settings.requireApproval
        ? `${planned} new item${planned === 1 ? "" : "s"} waiting for approval`
        : `${planned} new item${planned === 1 ? "" : "s"} scheduled to post`,
    });
  }
  return { planned };
}

/** Approve drafts: schedule them in the next free slot, or at `at` when given (calendar). */
export async function approveReel(supabase: Db, reelId: string, userId: string, now = new Date(), requestedAt?: Date) {
  let at = requestedAt;
  if (!at) {
    const settings = await getPublishingSettings(supabase);
    const { hours: peaks } = await getPeakHours(supabase, settings, now);
    at = slotAfter(await lastSlot(supabase), settings, peaks, now);
  }
  const { data, error } = await supabase
    .from("publications")
    .update({ status: "scheduled", scheduled_at: at.toISOString(), created_by: userId })
    .eq("reel_id", reelId)
    .eq("status", "draft")
    .select("id");
  if (error) throw new Error(`Could not approve: ${error.message}`);
  for (const p of data) await enqueuePublish(p.id, at);
  await syncReelStatus(supabase, reelId);
  return { scheduledAt: at, count: data.length };
}

/** Reject: cancel anything not yet posted and mark the Reel rejected. */
export async function rejectReel(supabase: Db, reelId: string) {
  const { data, error } = await supabase
    .from("publications")
    .update({ status: "cancelled" })
    .eq("reel_id", reelId)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id");
  if (error) throw new Error(`Could not reject: ${error.message}`);
  await dropQueuedJobs(supabase, data.map((p) => p.id));
  await supabase.from("reels").update({ status: "rejected", status_detail: null }).eq("id", reelId);
}

/** Move this Reel's scheduled posts to now (skips the spacing). */
export async function publishReelNow(supabase: Db, reelId: string, now = new Date()) {
  const { data, error } = await supabase
    .from("publications")
    .update({ scheduled_at: now.toISOString() })
    .eq("reel_id", reelId)
    .eq("status", "scheduled")
    .select("id");
  if (error) throw new Error(`Could not reschedule: ${error.message}`);
  for (const p of data) {
    const { data: moved } = await supabase
      .from("jobs")
      .update({ run_at: now.toISOString() })
      .eq("dedupe_key", jobKey(p.id))
      .eq("status", "queued")
      .select("id");
    if (!moved?.length) await enqueuePublish(p.id, now);
  }
  return data.length;
}

/** Move one scheduled post to another time (calendar drag or edit). */
export async function reschedulePublication(supabase: Db, publicationId: string, at: Date) {
  const { data, error } = await supabase
    .from("publications")
    .update({ scheduled_at: at.toISOString() })
    .eq("id", publicationId)
    .eq("status", "scheduled")
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`Could not reschedule: ${error.message}`);
  if (!data) return false;
  const { data: moved } = await supabase
    .from("jobs")
    .update({ run_at: at.toISOString() })
    .eq("dedupe_key", jobKey(publicationId))
    .eq("status", "queued")
    .select("id");
  if (!moved?.length) await enqueuePublish(publicationId, at);
  return true;
}

/**
 * Cancel one post (one account). When nothing else is left for the file, it
 * is marked rejected so the planner doesn’t schedule it again.
 */
export async function cancelPublication(supabase: Db, publicationId: string) {
  const { data, error } = await supabase
    .from("publications")
    .update({ status: "cancelled" })
    .eq("id", publicationId)
    .in("status", ["draft", "scheduled", "failed"])
    .select("id, reel_id")
    .maybeSingle();
  if (error) throw new Error(`Could not cancel: ${error.message}`);
  if (!data) return false;
  await dropQueuedJobs(supabase, [data.id]);
  const { count } = await supabase
    .from("publications")
    .select("id", { count: "exact", head: true })
    .eq("reel_id", data.reel_id)
    .neq("status", "cancelled");
  if ((count ?? 0) === 0) {
    await supabase.from("reels").update({ status: "rejected", status_detail: "Cancelled from the calendar" }).eq("id", data.reel_id);
  } else {
    await syncReelStatus(supabase, data.reel_id);
  }
  return true;
}

/** Try a failed post again from the start. */
export async function retryPublication(supabase: Db, publicationId: string, now = new Date()) {
  const { data, error } = await supabase
    .from("publications")
    .update({
      status: "scheduled",
      scheduled_at: now.toISOString(),
      attempts: 0,
      last_error: null,
      remote_container_id: null,
    })
    .eq("id", publicationId)
    .eq("status", "failed")
    .select("id, reel_id")
    .maybeSingle();
  if (error) throw new Error(`Could not retry: ${error.message}`);
  if (!data) return false;
  await enqueuePublish(data.id, now);
  await syncReelStatus(supabase, data.reel_id);
  return true;
}

export async function dropQueuedJobs(supabase: Db, publicationIds: string[]) {
  if (publicationIds.length === 0) return;
  await supabase
    .from("jobs")
    .delete()
    .in("dedupe_key", publicationIds.map(jobKey))
    .eq("status", "queued");
}
