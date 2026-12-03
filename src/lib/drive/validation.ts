import type { DriveFile, PlatformCheck, ReelValidation } from "@/lib/drive/types";

/**
 * Reels eligibility from Drive metadata alone (no download). Limits are taken
 * from Meta's docs (checked 2026-12-02):
 *  - Instagram: IG User Media reference, "Reel Specifications"
 *  - Facebook: Reels Publishing API guide, "Video Specifications" + error codes
 * Frame rate and codecs aren't in Drive metadata; Meta checks them on upload.
 */
export const REEL_LIMITS = {
  instagram: {
    mimeTypes: ["video/mp4", "video/quicktime"],
    minDurationMs: 3_000,
    maxDurationMs: 15 * 60_000,
    maxBytes: 300_000_000, // decimal MB: the conservative reading of "300MB"
    maxWidth: 1920,
    minAspect: 0.01,
    maxAspect: 10,
  },
  facebook: {
    recommendedMimeTypes: ["video/mp4"],
    minDurationMs: 3_000,
    maxDurationMs: 90_000,
    minShortSide: 540,
    minLongSide: 960,
    minAspect: 9 / 16,
    maxAspect: 16 / 9,
  },
} as const;

const NINE_SIXTEEN = 9 / 16;
const ASPECT_TOLERANCE = 0.02;

const seconds = (ms: number) => `${Math.round(ms / 100) / 10}s`;
const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;
const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

export type VideoMeta = {
  mimeType: string;
  sizeBytes: number | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
};

export type MediaKind = "video" | "image";
export type MediaMeta = VideoMeta & { kind: MediaKind };

export const mediaKindOf = (mimeType: string): MediaKind =>
  mimeType.startsWith("image/") ? "image" : "video";

export function mediaMetaFromDrive(file: DriveFile): MediaMeta {
  const num = (v: string | number | undefined) => {
    const n = typeof v === "string" ? Number(v) : v;
    return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null;
  };
  const kind = mediaKindOf(file.mimeType);
  const dims = kind === "image" ? file.imageMediaMetadata : file.videoMediaMetadata;
  return {
    kind,
    mimeType: file.mimeType,
    sizeBytes: num(file.size),
    durationMs: kind === "video" ? num(file.videoMediaMetadata?.durationMillis) : null,
    width: num(dims?.width),
    height: num(dims?.height),
  };
}

/**
 * Photo limits (checked 2026-12-02):
 *  - Instagram: content publishing guide — JPEG only, ≤ 8 MB, 4:5 to 1.91:1, width ≥ 320 (scaled to ≤ 1440)
 *  - Facebook: Page Photos reference — JPEG/BMP/PNG/GIF/TIFF, ≤ 10 MB (PNG > 1 MB may look pixelated)
 */
export const PHOTO_LIMITS = {
  instagram: { mimeTypes: ["image/jpeg"], maxBytes: 8_000_000, minAspect: 4 / 5, maxAspect: 1.91, minWidth: 320 },
  facebook: {
    mimeTypes: ["image/jpeg", "image/png", "image/gif", "image/bmp", "image/tiff"],
    maxBytes: 10_000_000,
    pngSoftLimit: 1_000_000,
  },
} as const;

export function validateImage(meta: VideoMeta, now = new Date()): ReelValidation {
  const ig: PlatformCheck = { ok: true, errors: [], warnings: [] };
  const fb: PlatformCheck = { ok: true, errors: [], warnings: [] };
  const IG = PHOTO_LIMITS.instagram;
  const FB = PHOTO_LIMITS.facebook;
  const pending = meta.width === null || meta.height === null;
  const label = meta.mimeType.replace("image/", "").toUpperCase();

  if (!(IG.mimeTypes as readonly string[]).includes(meta.mimeType)) {
    ig.errors.push(`${label} photos can't be posted — Instagram's API accepts JPEG only`);
  }
  if (!(FB.mimeTypes as readonly string[]).includes(meta.mimeType)) {
    fb.errors.push(`${label} isn't supported — use JPEG or PNG`);
  }
  if (meta.sizeBytes !== null) {
    if (meta.sizeBytes > IG.maxBytes) ig.errors.push(`Photo is ${mb(meta.sizeBytes)} — Instagram allows up to 8 MB`);
    if (meta.sizeBytes > FB.maxBytes) {
      fb.errors.push(`Photo is ${mb(meta.sizeBytes)} — Facebook allows up to 10 MB`);
    } else if (meta.mimeType === "image/png" && meta.sizeBytes > FB.pngSoftLimit) {
      fb.warnings.push("PNG over 1 MB may look pixelated on Facebook — JPEG is better");
    }
  }
  if (meta.width !== null && meta.height !== null) {
    const aspect = meta.width / meta.height;
    if (aspect < IG.minAspect - 0.005 || aspect > IG.maxAspect + 0.005) {
      ig.errors.push(`Aspect ratio ${meta.width}×${meta.height} — Instagram photos must be between 4:5 and 1.91:1`);
    }
    if (meta.width < IG.minWidth) ig.errors.push(`Width ${meta.width}px — Instagram needs at least 320px`);
  }

  ig.ok = ig.errors.length === 0;
  fb.ok = fb.errors.length === 0;
  const status = !ig.ok || !fb.ok ? "issues" : pending ? "pending" : "ok";
  return { status, checked_at: now.toISOString(), instagram: ig, facebook: fb };
}

/** Eligibility for any watched file — videos as Reels, photos as feed posts. */
export function validateMedia(meta: MediaMeta, now = new Date()): ReelValidation {
  return meta.kind === "image" ? validateImage(meta, now) : validateReel(meta, now);
}

export function validateReel(meta: VideoMeta, now = new Date()): ReelValidation {
  const ig: PlatformCheck = { ok: true, errors: [], warnings: [] };
  const fb: PlatformCheck = { ok: true, errors: [], warnings: [] };
  const IG = REEL_LIMITS.instagram;
  const FB = REEL_LIMITS.facebook;
  const pending = meta.durationMs === null || meta.width === null || meta.height === null;

  if (!(IG.mimeTypes as readonly string[]).includes(meta.mimeType)) {
    ig.errors.push(`Format ${meta.mimeType} isn't supported — use MP4 or MOV`);
  }
  if (!(FB.recommendedMimeTypes as readonly string[]).includes(meta.mimeType)) {
    fb.warnings.push("MP4 is the recommended format for Facebook Reels");
  }
  if (meta.sizeBytes !== null && meta.sizeBytes > IG.maxBytes) {
    ig.errors.push(`File is ${mb(meta.sizeBytes)} — Instagram allows up to ${mb(IG.maxBytes)}`);
  }

  if (meta.durationMs !== null) {
    const d = meta.durationMs;
    if (d < IG.minDurationMs) ig.errors.push(`Too short (${seconds(d)}) — minimum 3s`);
    if (d > IG.maxDurationMs) ig.errors.push(`Too long (${minutes(d)}) — maximum 15 min`);
    if (d < FB.minDurationMs) fb.errors.push(`Too short (${seconds(d)}) — minimum 3s`);
    if (d > FB.maxDurationMs) fb.errors.push(`Too long (${seconds(d)}) — Facebook Reels allow up to 90s`);
  }

  if (meta.width !== null && meta.height !== null) {
    const { width: w, height: h } = meta;
    const aspect = w / h;
    const ratio = `${w}×${h}`;

    if (aspect < IG.minAspect || aspect > IG.maxAspect) {
      ig.errors.push(`Aspect ratio ${ratio} is outside Instagram's allowed range`);
    }
    if (w > IG.maxWidth) ig.errors.push(`Width ${w}px — Instagram allows up to ${IG.maxWidth}px`);

    if (aspect < FB.minAspect - 0.005 || aspect > FB.maxAspect + 0.005) {
      fb.errors.push(`Aspect ratio ${ratio} — Facebook needs between 9:16 and 16:9`);
    }
    if (Math.min(w, h) < FB.minShortSide || Math.max(w, h) < FB.minLongSide) {
      fb.errors.push(`Resolution ${ratio} — Facebook needs at least 540×960`);
    }

    if (Math.abs(aspect - NINE_SIXTEEN) > ASPECT_TOLERANCE) {
      const note = `Not 9:16 (${ratio}) — may be cropped or letterboxed`;
      ig.warnings.push(note);
      fb.warnings.push(note);
    }
  }

  ig.ok = ig.errors.length === 0;
  fb.ok = fb.errors.length === 0;
  const status = !ig.ok || !fb.ok ? "issues" : pending ? "pending" : "ok";

  return { status, checked_at: now.toISOString(), instagram: ig, facebook: fb };
}
