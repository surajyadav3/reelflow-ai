import "server-only";
import { requireAdmin } from "@/lib/auth";
import type { ReelValidation } from "@/lib/drive/types";
import { getDataMode } from "@/lib/env";
import { getIntegrationStatus } from "@/lib/integrations";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sampleReelsLibrary } from "@/mocks/reels";
import { driveSettingsSchema } from "@/services/drive/connection";
import type { DriveSource, ReelsLibraryData } from "@/types/reels";

const LIMIT = 200;

export async function getReelsLibrary(): Promise<ReelsLibraryData> {
  if (getDataMode() === "preview") return sampleReelsLibrary;
  await requireAdmin();

  // User-scoped client: RLS applies, and token columns aren't selectable.
  const supabase = await createClient();
  const [reelsRes, connectionRes, drive] = await Promise.all([
    supabase
      .from("reels")
      .select(
        "id, drive_file_id, file_name, mime_type, media_kind, size_bytes, duration_ms, width, height, status, status_detail, validation, drive_removed_at, created_at, publications(id, platform, status, scheduled_at, permalink, last_error), generated_content(hook, summary, is_selected)",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("integration_connections")
      .select("account_email, settings, connection_status, last_synced_at, last_error")
      .eq("provider", "google_drive")
      .maybeSingle(),
    Promise.resolve(getIntegrationStatus("google_drive")),
  ]);
  if (reelsRes.error) throw new Error(`Could not load Reels: ${reelsRes.error.message}`);
  if (connectionRes.error) throw new Error(`Could not load Drive status: ${connectionRes.error.message}`);

  let source: DriveSource;
  const connection = connectionRes.data;
  if (!drive.configured) {
    source = { kind: "awaiting_configuration", missingEnv: drive.missingEnv };
  } else if (!connection) {
    source = { kind: "not_connected" };
  } else {
    const settings = driveSettingsSchema.safeParse(connection.settings);
    const folderId = settings.success ? settings.data.folder_id : undefined;
    // jobs is service-role only; the caller is a verified admin.
    const { count: queuedScans } = await createAdminClient()
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("type", "drive.scan")
      .in("status", ["queued", "running"]);
    source = {
      kind: "connected",
      accountEmail: connection.account_email,
      healthy: connection.connection_status === "connected",
      folder: folderId
        ? { id: folderId, name: (settings.success && settings.data.folder_name) || folderId }
        : null,
      lastSyncedAt: connection.last_synced_at,
      lastError: connection.last_error,
      scanQueued: (queuedScans ?? 0) > 0,
    };
  }

  return {
    mode: "live",
    drive: source,
    total: reelsRes.count ?? reelsRes.data.length,
    limit: LIMIT,
    now: Date.now(),
    reels: reelsRes.data.map((r) => ({
      id: r.id,
      driveFileId: r.drive_file_id,
      fileName: r.file_name,
      mimeType: r.mime_type,
      mediaKind: r.media_kind === "image" ? "image" : "video",
      caption: (() => {
        const c = r.generated_content.find((g) => g.is_selected);
        return c ? { hook: c.hook, summary: c.summary } : null;
      })(),
      publications: r.publications
        .filter((p) => p.status !== "cancelled")
        .map((p) => ({
          id: p.id,
          platform: p.platform,
          status: p.status,
          scheduledAt: p.scheduled_at,
          permalink: p.permalink,
          lastError: p.last_error,
        })),
      sizeBytes: r.size_bytes,
      durationMs: r.duration_ms,
      width: r.width,
      height: r.height,
      status: r.status,
      statusDetail: r.status_detail,
      validation: (r.validation as ReelValidation | null) ?? null,
      removedFromDrive: !!r.drive_removed_at,
      detectedAt: r.created_at,
    })),
  };
}
