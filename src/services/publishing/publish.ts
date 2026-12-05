import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppUrl, getTokenEncryptionKey, isPublicAppUrl } from "@/lib/env";
import { MetaApiError } from "@/lib/meta/graph";
import {
  fbPermalink,
  fbPostPhoto,
  fbPublishReel,
  fbReelStatus,
  igContainerStatus,
  igCreateContainer,
  igPermalink,
  igPublish,
  igPublishingQuota,
} from "@/lib/meta/publish";
import { mediaFileName, signMediaToken, type MediaVariant } from "@/lib/media/signed-url";
import { logActivity } from "@/services/activity";
import { DeferJob, PermanentJobError } from "@/services/jobs/errors";
import { getAccountGraph, handleMetaAuthError, MetaReconnectRequired } from "@/services/meta/accounts";
import { getPublishingSettings, syncReelStatus } from "@/services/publishing/queue";
import type { Database, Tables } from "@/types/database";

type Db = SupabaseClient<Database>;

const POLL_SECONDS = 30;
const PAUSED_RECHECK_SECONDS = 300;
const QUOTA_RECHECK_SECONDS = 3600;
/** Give up on Meta's processing after this long (Instagram suggests ≤ 5 min of polling; videos can take longer). */
const MAX_PROCESSING_MS = 30 * 60_000;

const platformLabel = (p: string) => (p === "instagram" ? "Instagram" : "Facebook");

/**
 * Signed link Meta downloads the file from. `variant: "ig-photo"` serves a
 * photo converted to an Instagram-ready JPEG (any shape, PNG/WebP/…).
 */
export function buildMediaUrl(
  reel: { drive_file_id: string; file_name: string; mime_type: string },
  { variant }: { variant?: MediaVariant } = {},
): string {
  const secret = getTokenEncryptionKey();
  if (!secret) throw new PermanentJobError("TOKEN_ENCRYPTION_KEY is not set");
  const token = signMediaToken(reel.drive_file_id, secret, { variant });
  const mime = variant === "ig-photo" ? "image/jpeg" : reel.mime_type;
  return `${getAppUrl()}/api/media/${token}/${mediaFileName(reel.file_name, mime)}`;
}

type Ctx = { supabase: Db; job: Tables<"jobs">; signal: AbortSignal };

/**
 * One step of one post. Called by the publish.run job; resumes from whatever
 * Meta already has (container / video id saved on the publication), and
 * defers itself while Meta is processing.
 */
export async function runPublication(publicationId: string, { supabase, job, signal }: Ctx): Promise<void> {
  const { data: pub, error } = await supabase
    .from("publications")
    .select("*, reels(drive_file_id, file_name, mime_type, media_kind, drive_removed_at)")
    .eq("id", publicationId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the publication: ${error.message}`);
  if (!pub || !pub.reels) return; // deleted
  if (pub.status !== "scheduled" && pub.status !== "publishing") return; // draft, cancelled, done or failed
  const reel = pub.reels;

  const fail = async (message: string) => {
    await supabase
      .from("publications")
      .update({ status: "failed", last_error: message.slice(0, 1000), remote_container_id: null })
      .eq("id", pub.id);
    await syncReelStatus(supabase, pub.reel_id);
    await logActivity(supabase, {
      level: "error",
      event: "publish.failed",
      message: `${platformLabel(pub.platform)} post failed: ${reel.file_name}`,
      reel_id: pub.reel_id,
      publication_id: pub.id,
      metadata: { detail: message.slice(0, 300) },
    });
    return new PermanentJobError(message);
  };

  const done = async (mediaId: string, permalink: string | null) => {
    await supabase
      .from("publications")
      .update({
        status: "published",
        media_id: mediaId,
        permalink,
        published_at: new Date().toISOString(),
        last_error: null,
        remote_container_id: null,
      })
      .eq("id", pub.id);
    await syncReelStatus(supabase, pub.reel_id);
    await logActivity(supabase, {
      level: "success",
      event: "publish.published",
      message: `Posted to ${platformLabel(pub.platform)}: ${reel.file_name}`,
      reel_id: pub.reel_id,
      publication_id: pub.id,
      metadata: permalink ? { detail: permalink, permalink } : {},
    });
  };

  const saveContainer = (id: string | null) =>
    supabase.from("publications").update({ remote_container_id: id }).eq("id", pub.id);

  // ── Gates ────────────────────────────────────────────────────────────────
  if (!pub.remote_container_id) {
    const settings = await getPublishingSettings(supabase);
    if (settings.paused) throw new DeferJob(PAUSED_RECHECK_SECONDS, "Posting is paused");
    const wait = pub.scheduled_at ? new Date(pub.scheduled_at).getTime() - Date.now() : 0;
    if (wait > 5_000) throw new DeferJob(wait / 1000, "Scheduled for later");
  }
  if (reel.drive_removed_at) throw await fail("The file was removed from the Drive folder");
  if (!isPublicAppUrl()) {
    throw await fail(
      "Meta downloads the file from this app, so it must run on a public HTTPS address — deploy it and set NEXT_PUBLIC_APP_URL",
    );
  }

  if (pub.status === "scheduled") {
    await supabase.from("publications").update({ status: "publishing", attempts: job.attempts }).eq("id", pub.id);
    await syncReelStatus(supabase, pub.reel_id);
  }

  const processingTooLong = () => Date.now() - new Date(job.created_at).getTime() > MAX_PROCESSING_MS;
  const caption = pub.caption ?? "";

  try {
    const { graph, account } = await getAccountGraph(supabase, pub.social_account_id, signal);

    // ── Instagram ──────────────────────────────────────────────────────────
    if (pub.platform === "instagram") {
      if (!pub.remote_container_id) {
        const quota = await igPublishingQuota(graph, account.account_id).catch(() => null);
        if (quota && quota.used >= quota.total) {
          throw new DeferJob(QUOTA_RECHECK_SECONDS, `Instagram's 24-hour limit reached (${quota.used}/${quota.total})`);
        }
        const { data: content } = await supabase
          .from("generated_content")
          .select("cover_offset_ms")
          .eq("reel_id", pub.reel_id)
          .eq("is_selected", true)
          .maybeSingle();
        const containerId = await igCreateContainer(graph, account.account_id, {
          kind: reel.media_kind === "image" ? "image" : "video",
          url: buildMediaUrl(reel, reel.media_kind === "image" ? { variant: "ig-photo" } : {}),
          caption,
          coverOffsetMs: reel.media_kind === "image" ? null : content?.cover_offset_ms,
        });
        await saveContainer(containerId);
        throw new DeferJob(reel.media_kind === "image" ? 5 : POLL_SECONDS, "Instagram is processing the upload");
      }

      const status = await igContainerStatus(graph, pub.remote_container_id);
      if (status.code === "FINISHED") {
        const mediaId = await igPublish(graph, account.account_id, pub.remote_container_id);
        const permalink = await igPermalink(graph, mediaId).catch(() => null);
        await done(mediaId, permalink);
        return;
      }
      if (status.code === "PUBLISHED") {
        // Published on an earlier attempt that didn't get to record it.
        await done(pub.remote_container_id, null);
        return;
      }
      if (status.code === "IN_PROGRESS") {
        if (processingTooLong()) throw await fail("Instagram took too long to process the video");
        throw new DeferJob(POLL_SECONDS, "Instagram is processing the upload");
      }
      throw await fail(
        status.code === "EXPIRED"
          ? "Instagram's upload expired before it was published"
          : `Instagram rejected the file${status.detail ? `: ${status.detail}` : ""}`,
      );
    }

    // ── Facebook photo ─────────────────────────────────────────────────────
    if (reel.media_kind === "image") {
      const photo = await fbPostPhoto(graph, account.account_id, { url: buildMediaUrl(reel), caption });
      const id = photo.postId ?? photo.id;
      await done(id, await fbPermalink(graph, id).catch(() => null));
      return;
    }

    // ── Facebook Reel ──────────────────────────────────────────────────────
    if (!pub.remote_container_id) {
      const videoId = await fbPublishReel(graph, account.account_id, { url: buildMediaUrl(reel), description: caption });
      await saveContainer(videoId);
      throw new DeferJob(POLL_SECONDS, "Facebook is processing the Reel");
    }
    const status = await fbReelStatus(graph, pub.remote_container_id);
    if (status.state === "published") {
      await done(pub.remote_container_id, await fbPermalink(graph, pub.remote_container_id).catch(() => null));
      return;
    }
    if (status.state === "error") throw await fail(`Facebook rejected the Reel: ${status.reason}`);
    if (processingTooLong()) throw await fail("Facebook took too long to process the Reel");
    throw new DeferJob(POLL_SECONDS, "Facebook is processing the Reel");
  } catch (err) {
    if (err instanceof DeferJob || err instanceof PermanentJobError) throw err;
    if (err instanceof MetaReconnectRequired) throw await fail(err.message);
    if (err instanceof MetaApiError) {
      if (err.tokenInvalid) {
        await handleMetaAuthError(supabase, pub.social_account_id, err);
        throw await fail(`Reconnect Instagram & Facebook — ${err.message}`);
      }
      if (!err.retryable || job.attempts >= job.max_attempts) throw await fail(err.message);
      await supabase.from("publications").update({ last_error: err.message.slice(0, 1000) }).eq("id", pub.id);
      throw err; // retried with backoff
    }
    if (job.attempts >= job.max_attempts) {
      throw await fail(err instanceof Error ? err.message : String(err));
    }
    throw err;
  }
}
