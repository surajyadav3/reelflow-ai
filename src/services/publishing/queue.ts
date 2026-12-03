import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReelValidation } from "@/lib/drive/types";
import { renderCaption } from "@/lib/publishing/caption";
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
};

export async function getPublishingSettings(supabase: Db): Promise<PublishingSettings> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("require_approval, publishing_paused, caption_template, default_hashtags, default_platforms, post_spacing_minutes")
    .single();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  return {
    requireApproval: data.require_approval,
    paused: data.publishing_paused,
    captionTemplate: data.caption_template,
    hashtags: data.default_hashtags,
    defaultPlatforms: data.default_platforms,
    spacingMinutes: data.post_spacing_minutes,
  };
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
    .select("id, file_name, validation")
    .eq("status", "uploaded")
    .is("drive_removed_at", null)
    .in("validation->>status", ["ok", "issues"])
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw new Error(`Could not load new reels: ${error.message}`);
  if (reels.length === 0) return { planned: 0 };

  const settings = await getPublishingSettings(supabase);
  let slot = await lastSlot(supabase);
  let planned = 0;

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

    const caption = renderCaption(settings.captionTemplate, { fileName: reel.file_name }, settings.hashtags);
    const at = settings.requireApproval ? null : nextSlot(slot, settings.spacingMinutes, now);
    const { data: inserted, error: insertError } = await supabase
      .from("publications")
      .insert(
        plan.targets.map((t) => ({
          reel_id: reel.id,
          social_account_id: t.accountId,
          platform: t.platform,
          caption,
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

/** Approve drafts: schedule them in the next free slot. */
export async function approveReel(supabase: Db, reelId: string, userId: string, now = new Date()) {
  const settings = await getPublishingSettings(supabase);
  const at = nextSlot(await lastSlot(supabase), settings.spacingMinutes, now);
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
