import { NextResponse, type NextRequest } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { DriveReconnectRequired, getDriveClient } from "@/services/drive/connection";

/**
 * Thumbnail proxy. Drive thumbnail links are short-lived and need the OAuth
 * token, so the browser can't load them directly. Only files that are already
 * Reels can be requested — this is not a general Drive file proxy.
 */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/drive/thumbnail/[fileId]">) {
  const admin = await getCurrentAdmin();
  if (!admin) return new NextResponse(null, { status: 401 });

  const { fileId } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return new NextResponse(null, { status: 400 });

  const supabase = createAdminClient();
  const { data: reel } = await supabase
    .from("reels")
    .select("id")
    .eq("drive_file_id", fileId)
    .maybeSingle();
  if (!reel) return new NextResponse(null, { status: 404 });

  try {
    const { client } = await getDriveClient(supabase);
    const image = await client.fetchThumbnail(fileId);
    if (!image?.body) return new NextResponse(null, { status: 404 });
    return new NextResponse(image.body, {
      headers: {
        "Content-Type": image.headers.get("Content-Type") ?? "image/jpeg",
        // Private: never cached by shared caches. One hour in the browser.
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (!(err instanceof DriveReconnectRequired)) {
      console.error("[drive] thumbnail failed", err instanceof Error ? err.message : err);
    }
    return new NextResponse(null, { status: 502 });
  }
}
