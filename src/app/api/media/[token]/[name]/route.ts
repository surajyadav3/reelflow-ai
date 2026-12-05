import { NextResponse, type NextRequest } from "next/server";
import { getTokenEncryptionKey } from "@/lib/env";
import { DriveApiError } from "@/lib/google/drive";
import { toInstagramJpeg } from "@/lib/media/instagram-photo";
import { verifyMediaToken } from "@/lib/media/signed-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriveReconnectRequired, getDriveClient } from "@/services/drive/connection";

/**
 * Public, signed, short-lived media link: Meta's servers download the video or
 * photo from here when publishing (video_url / image_url / file_url). Bytes are
 * streamed straight from Google Drive — nothing is stored. A link names one
 * Drive file that is a known Reel and expires after a few hours.
 */
export const maxDuration = 300;

const NO_STORE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

async function resolve(ctx: RouteContext<"/api/media/[token]/[name]">) {
  const secret = getTokenEncryptionKey();
  if (!secret) return null;
  const { token } = await ctx.params;
  const verified = verifyMediaToken(token, secret);
  if (!verified) return null;

  const supabase = createAdminClient();
  const { data: reel } = await supabase
    .from("reels")
    .select("drive_file_id, mime_type, size_bytes, drive_removed_at")
    .eq("drive_file_id", verified.driveFileId)
    .maybeSingle();
  if (!reel || reel.drive_removed_at) return null;
  const convert = verified.variant === "ig-photo" && reel.mime_type.startsWith("image/");
  return { supabase, reel, convert };
}

export async function HEAD(_request: NextRequest, ctx: RouteContext<"/api/media/[token]/[name]">) {
  const found = await resolve(ctx);
  if (!found) return new NextResponse(null, { status: 404, headers: NO_STORE });
  if (found.convert) {
    // Size is only known after converting; GET sends it.
    return new NextResponse(null, { status: 200, headers: { ...NO_STORE, "Content-Type": "image/jpeg" } });
  }
  const headers: Record<string, string> = { ...NO_STORE, "Content-Type": found.reel.mime_type, "Accept-Ranges": "bytes" };
  if (found.reel.size_bytes) headers["Content-Length"] = String(found.reel.size_bytes);
  return new NextResponse(null, { status: 200, headers });
}

export async function GET(request: NextRequest, ctx: RouteContext<"/api/media/[token]/[name]">) {
  const found = await resolve(ctx);
  if (!found) return new NextResponse(null, { status: 404, headers: NO_STORE });

  const range = request.headers.get("range");
  try {
    const { client } = await getDriveClient(found.supabase, request.signal);
    if (found.convert) {
      const original = await client.fetchMedia(found.reel.drive_file_id, null);
      const jpeg = await toInstagramJpeg(Buffer.from(await original.arrayBuffer()));
      const headers = new Headers(NO_STORE);
      headers.set("Content-Type", "image/jpeg");
      headers.set("Content-Length", String(jpeg.length));
      return new NextResponse(new Uint8Array(jpeg), { status: 200, headers });
    }
    const upstream = await client.fetchMedia(found.reel.drive_file_id, range && /^bytes=\d*-\d*$/.test(range) ? range : null);
    const headers = new Headers(NO_STORE);
    headers.set("Content-Type", found.reel.mime_type);
    headers.set("Accept-Ranges", "bytes");
    for (const name of ["Content-Length", "Content-Range"]) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status === 206 ? 206 : 200, headers });
  } catch (err) {
    if (err instanceof DriveApiError && (err.status === 404 || err.status === 403)) {
      return new NextResponse(null, { status: 404, headers: NO_STORE });
    }
    if (err instanceof DriveApiError && err.status === 416) {
      return new NextResponse(null, { status: 416, headers: NO_STORE });
    }
    if (!(err instanceof DriveReconnectRequired)) {
      console.error("[media] stream failed", err instanceof Error ? err.message : err);
    }
    return new NextResponse(null, { status: 502, headers: NO_STORE });
  }
}
