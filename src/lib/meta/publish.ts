import "server-only";
import type { GraphClient } from "@/lib/meta/graph";

/**
 * Graph API publishing calls (v27.0, checked 2026-12-02). Each function is one
 * documented step, so the publish job can resume between steps.
 *
 * Instagram (Content Publishing guide):
 *   POST /{ig-user-id}/media           → container (image_url | media_type=REELS + video_url)
 *   GET  /{container}?fields=status_code,status   — poll until FINISHED
 *   POST /{ig-user-id}/media_publish   creation_id → media id
 *   GET  /{ig-user-id}/content_publishing_limit   — rolling 24h quota
 *
 * Facebook Page Reels (Reels Publishing guide):
 *   POST /{page-id}/video_reels upload_phase=start  → video_id, upload_url
 *   POST rupload upload_url, header file_url        — Meta fetches the file
 *   POST /{page-id}/video_reels upload_phase=finish, video_state=PUBLISHED
 *   GET  /{video_id}?fields=status                  — poll until published
 *
 * Facebook Page photo: POST /{page-id}/photos url, caption, published=true.
 */

// ── Instagram ───────────────────────────────────────────────────────────────

export type IgContainerStatus = "IN_PROGRESS" | "FINISHED" | "ERROR" | "EXPIRED" | "PUBLISHED";

export async function igCreateContainer(
  graph: GraphClient,
  igUserId: string,
  media: { kind: "video" | "image"; url: string; caption: string; coverOffsetMs?: number | null },
): Promise<string> {
  const params =
    media.kind === "image"
      ? { image_url: media.url, caption: media.caption }
      : {
          media_type: "REELS",
          video_url: media.url,
          caption: media.caption,
          // Appear in the main feed as well as the Reels tab.
          share_to_feed: true,
          // Cover frame (ms) picked by the AI; default is the first frame.
          thumb_offset: media.coverOffsetMs ?? undefined,
        };
  const res = await graph.post<{ id: string }>(`/${igUserId}/media`, params);
  return res.id;
}

export async function igContainerStatus(
  graph: GraphClient,
  containerId: string,
): Promise<{ code: IgContainerStatus; detail: string | null }> {
  const res = await graph.get<{ status_code?: IgContainerStatus; status?: string }>(`/${containerId}`, {
    fields: "status_code,status",
  });
  return { code: res.status_code ?? "IN_PROGRESS", detail: res.status ?? null };
}

export async function igPublishingQuota(
  graph: GraphClient,
  igUserId: string,
): Promise<{ used: number; total: number } | null> {
  const res = await graph.get<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
    `/${igUserId}/content_publishing_limit`,
    { fields: "quota_usage,config" },
  );
  const row = res.data?.[0];
  if (typeof row?.quota_usage !== "number" || typeof row.config?.quota_total !== "number") return null;
  return { used: row.quota_usage, total: row.config.quota_total };
}

export async function igPublish(graph: GraphClient, igUserId: string, containerId: string): Promise<string> {
  const res = await graph.post<{ id: string }>(`/${igUserId}/media_publish`, { creation_id: containerId });
  return res.id;
}

export async function igPermalink(graph: GraphClient, mediaId: string): Promise<string | null> {
  const res = await graph.get<{ permalink?: string }>(`/${mediaId}`, { fields: "permalink" });
  return res.permalink ?? null;
}

// ── Facebook ────────────────────────────────────────────────────────────────

/** start → hosted upload (Meta fetches fileUrl) → finish. Returns the video id. */
export async function fbPublishReel(
  graph: GraphClient,
  pageId: string,
  media: { url: string; description: string },
): Promise<string> {
  const start = await graph.post<{ video_id: string; upload_url?: string }>(`/${pageId}/video_reels`, {
    upload_phase: "start",
  });
  const uploadUrl =
    start.upload_url ?? `https://rupload.facebook.com/video-upload/${graph.version}/${start.video_id}`;
  const upload = await graph.uploadHostedFile(uploadUrl, media.url);
  if (!upload.success) throw new Error("Facebook didn't accept the video upload");
  await graph.post(`/${pageId}/video_reels`, {
    video_id: start.video_id,
    upload_phase: "finish",
    video_state: "PUBLISHED",
    description: media.description,
  });
  return start.video_id;
}

type Phase = { status?: string; errors?: { code?: number; message?: string }[] };
export type FbVideoStatus = {
  video_status?: string;
  uploading_phase?: Phase;
  processing_phase?: Phase;
  publishing_phase?: Phase & { publish_status?: string };
};

/** Reduce Meta's phase report to: still working, published, or failed (with reason). */
export function interpretFbReelStatus(status: FbVideoStatus | undefined):
  | { state: "processing" }
  | { state: "published" }
  | { state: "error"; reason: string } {
  if (!status) return { state: "processing" };
  for (const [name, phase] of [
    ["upload", status.uploading_phase],
    ["processing", status.processing_phase],
    ["publishing", status.publishing_phase],
  ] as const) {
    if (phase?.status === "error") {
      return { state: "error", reason: phase.errors?.[0]?.message ?? `Facebook ${name} step failed` };
    }
  }
  if (status.video_status === "error" || status.video_status === "expired") {
    return { state: "error", reason: `Facebook reported the video as ${status.video_status}` };
  }
  const pub = status.publishing_phase;
  if (pub?.status === "complete" && (pub.publish_status ?? "published") === "published") return { state: "published" };
  return { state: "processing" };
}

export async function fbReelStatus(graph: GraphClient, videoId: string) {
  const res = await graph.get<{ status?: FbVideoStatus }>(`/${videoId}`, { fields: "status" });
  return interpretFbReelStatus(res.status);
}

export async function fbPostPhoto(
  graph: GraphClient,
  pageId: string,
  media: { url: string; caption: string },
): Promise<{ id: string; postId: string | null }> {
  const res = await graph.post<{ id: string; post_id?: string }>(`/${pageId}/photos`, {
    url: media.url,
    caption: media.caption,
    published: true,
  });
  return { id: res.id, postId: res.post_id ?? null };
}

export async function fbPermalink(graph: GraphClient, objectId: string): Promise<string | null> {
  const res = await graph.get<{ permalink_url?: string }>(`/${objectId}`, { fields: "permalink_url" });
  const url = res.permalink_url;
  if (!url) return null;
  return url.startsWith("/") ? `https://www.facebook.com${url}` : url;
}
