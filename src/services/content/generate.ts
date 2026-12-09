import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildCaptionRequest, CAPTION_SCHEMA, CAPTION_SYSTEM, finaliseCaptions } from "@/lib/ai/caption-prompt";
import { GeminiClient, GeminiError, type GeminiPart } from "@/lib/ai/gemini";
import { getGeminiConfig } from "@/lib/env";
import { logActivity } from "@/services/activity";
import { productForCaption } from "@/services/catalog/matching";
import { getDriveClient } from "@/services/drive/connection";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;

/** Bigger videos are captioned from a still (streaming them to Gemini wouldn't fit one job). */
export const MAX_VIDEO_BYTES_FOR_AI = 120_000_000;
const MAX_INLINE_BYTES = 15_000_000;

export class CaptionUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaptionUnavailable";
  }
}

async function readAll(res: Response): Promise<Uint8Array> {
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Gemini watches the video (or looks at the photo) and writes the captions.
 * Saves a new selected generated_content version and marks the Reel
 * content_generated. Throws GeminiError (retryable or not) or CaptionUnavailable.
 */
export async function generateCaptionsForReel(
  supabase: Db,
  reelId: string,
  { signal, deadline }: { signal?: AbortSignal; deadline: number },
) {
  const config = getGeminiConfig();
  if (!config) throw new CaptionUnavailable("GEMINI_API_KEY isn't set");

  const { data: reel, error } = await supabase
    .from("reels")
    .select("id, drive_file_id, file_name, mime_type, media_kind, size_bytes, duration_ms, drive_removed_at")
    .eq("id", reelId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the file: ${error.message}`);
  if (!reel || reel.drive_removed_at) throw new CaptionUnavailable("The file is no longer in the Drive folder");

  const { data: settings } = await supabase.from("app_settings").select("caption_guidelines, default_hashtags").single();
  // Product from the store catalogue (linked, or clearly named in the file name). Best effort.
  const product = await productForCaption(supabase, reel).catch((err) => {
    console.error("[content] product lookup failed", err);
    return null;
  });
  const { client: drive } = await getDriveClient(supabase, signal);
  const gemini = new GeminiClient(config.apiKey, signal);

  const kind = reel.media_kind === "image" ? "image" : "video";
  let mediaPart: GeminiPart;
  let source: "full" | "thumbnail" = "full";
  let uploadedName: string | null = null;

  if (kind === "image") {
    const bytes = await readAll(await drive.fetchMedia(reel.drive_file_id));
    if (bytes.byteLength > MAX_INLINE_BYTES) throw new CaptionUnavailable("Photo is too large to caption");
    mediaPart = { inlineData: { mimeType: reel.mime_type, data: Buffer.from(bytes).toString("base64") } };
  } else if (reel.size_bytes && reel.size_bytes <= MAX_VIDEO_BYTES_FOR_AI) {
    const media = await drive.fetchMedia(reel.drive_file_id);
    if (!media.body) throw new CaptionUnavailable("Drive returned an empty file");
    const file = await gemini.uploadFile(media.body, {
      sizeBytes: reel.size_bytes,
      mimeType: reel.mime_type,
      displayName: `reelflow-${reel.id}`,
    });
    uploadedName = file.name;
    const active = await gemini.waitUntilActive(file.name, deadline - 15_000);
    mediaPart = { fileData: { mimeType: active.mimeType || reel.mime_type, fileUri: active.uri } };
  } else {
    const thumb = await drive.fetchThumbnail(reel.drive_file_id, 1080);
    if (!thumb) throw new CaptionUnavailable("Drive has no preview image for this video yet");
    mediaPart = {
      inlineData: { mimeType: thumb.headers.get("Content-Type") ?? "image/jpeg", data: Buffer.from(await readAll(thumb)).toString("base64") },
    };
    source = "thumbnail";
  }

  try {
    const request = {
      system: CAPTION_SYSTEM,
      schema: CAPTION_SCHEMA,
      parts: [
        mediaPart,
        {
          text: buildCaptionRequest({
            fileName: reel.file_name,
            kind,
            durationMs: reel.duration_ms,
            guidelines: settings?.caption_guidelines ?? "",
            source,
            product,
          }),
        },
      ],
    };
    let model = config.model;
    let raw: unknown;
    try {
      raw = await gemini.generateJson(model, request);
    } catch (err) {
      // Busy / rate limited / model retired → the lighter free model.
      if (!(err instanceof GeminiError) || !(err.retryable || err.status === 404) || config.fallbackModel === model) throw err;
      model = config.fallbackModel;
      raw = await gemini.generateJson(model, request);
    }

    const result = finaliseCaptions(raw, {
      defaultHashtags: settings?.default_hashtags ?? [],
      productUrl: product?.url ?? null,
      durationMs: reel.duration_ms,
    });

    const { data: last } = await supabase
      .from("generated_content")
      .select("version")
      .eq("reel_id", reel.id)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    await supabase.from("generated_content").update({ is_selected: false }).eq("reel_id", reel.id).eq("is_selected", true);
    const { error: insertError } = await supabase.from("generated_content").insert({
      reel_id: reel.id,
      version: (last?.version ?? 0) + 1,
      instagram_caption: result.instagramCaption,
      facebook_caption: result.facebookCaption,
      hook: result.hook,
      cta: result.cta,
      hashtags: result.hashtags,
      summary: result.summary,
      is_product: result.isProduct,
      product_url: result.isProduct ? (product?.url ?? null) : null,
      cover_offset_ms: kind === "video" && source === "full" ? result.coverOffsetMs : null,
      tone: result.isProduct ? "shop" : "engagement",
      model,
      is_selected: true,
    });
    if (insertError) throw new Error(`Could not save captions: ${insertError.message}`);

    await supabase
      .from("reels")
      .update({ status: "content_generated", status_detail: source === "thumbnail" ? "Captioned from a still (large video)" : null })
      .eq("id", reel.id)
      .in("status", ["uploaded", "processing", "content_generated"]);
    await logActivity(supabase, {
      level: "success",
      event: "content.generated",
      message: `Captions written: ${reel.file_name}`,
      reel_id: reel.id,
      metadata: { detail: result.hook },
    });
    return result;
  } finally {
    if (uploadedName) await gemini.deleteFile(uploadedName);
  }
}

/** AI couldn't caption it: move on with the Settings template so posting isn't blocked. */
export async function fallBackToTemplate(supabase: Db, reelId: string, reason: string) {
  await supabase
    .from("reels")
    .update({ status: "content_generated", status_detail: `AI caption unavailable — template used (${reason})`.slice(0, 500) })
    .eq("id", reelId)
    .in("status", ["uploaded", "processing"]);
  await logActivity(supabase, {
    level: "warning",
    event: "content.fallback",
    message: "AI caption unavailable — using the template",
    reel_id: reelId,
    metadata: { detail: reason.slice(0, 300) },
  });
}
