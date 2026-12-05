import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Short-lived, unguessable links Meta uses to download a video/photo straight
 * from Drive through /api/media (nothing is stored). Signed with a key derived
 * from TOKEN_ENCRYPTION_KEY; a token names one Drive file and expires.
 */
const VERSION = "m1";
export const MEDIA_LINK_TTL_SECONDS = 6 * 60 * 60; // Meta may fetch Reels well after the request

/** "ig-photo": serve the photo converted to an Instagram-ready JPEG (see lib/media/instagram-photo.ts). */
export type MediaVariant = "ig-photo";

function keyFrom(secret: string): Buffer {
  return createHash("sha256").update(`reelflow-media-link:${secret}`).digest();
}

export function signMediaToken(
  driveFileId: string,
  secret: string,
  { ttlSeconds = MEDIA_LINK_TTL_SECONDS, now = Date.now(), variant }: { ttlSeconds?: number; now?: number; variant?: MediaVariant } = {},
): string {
  const payload = Buffer.from(
    JSON.stringify({ v: VERSION, f: driveFileId, e: Math.floor(now / 1000) + ttlSeconds, ...(variant ? { x: variant } : {}) }),
  ).toString("base64url");
  const sig = createHmac("sha256", keyFrom(secret)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyMediaToken(
  token: string,
  secret: string,
  now = Date.now(),
): { driveFileId: string; variant?: MediaVariant } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", keyFrom(secret)).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (data.v !== VERSION || typeof data.f !== "string" || typeof data.e !== "number") return null;
    if (data.e * 1000 < now) return null;
    if (data.x !== undefined && data.x !== "ig-photo") return null;
    return data.x ? { driveFileId: data.f, variant: data.x } : { driveFileId: data.f };
  } catch {
    return null;
  }
}

/** File-name segment for the URL (some fetchers look at the extension). */
export function mediaFileName(fileName: string, mimeType: string): string {
  const ext =
    { "video/mp4": "mp4", "video/quicktime": "mov", "image/jpeg": "jpg", "image/png": "png" }[mimeType] ??
    mimeType.split("/")[1] ??
    "bin";
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 60) || "media";
  return `${base}.${ext}`;
}
