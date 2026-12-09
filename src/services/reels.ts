import "server-only";
import { requireAdmin } from "@/lib/auth";
import type { ReelValidation } from "@/lib/drive/types";
import { getDataMode } from "@/lib/env";
import { getIntegrationStatus } from "@/lib/integrations";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { sampleReelsLibrary } from "@/mocks/reels";
import { driveSettingsSchema } from "@/services/drive/connection";
import { likePattern } from "@/services/catalog/websites";
import type { CollectionSummary, DriveSource, LibraryFilters, ReelsLibraryData } from "@/types/reels";

const LIMIT = 200;

export const NO_FILTERS: LibraryFilters = { q: "", tag: null, collection: null, status: null, kind: null };

export async function getReelsLibrary(filters: LibraryFilters = NO_FILTERS): Promise<ReelsLibraryData> {
  if (getDataMode() === "preview") return { ...sampleReelsLibrary, filters };
  await requireAdmin();

  // User-scoped client: RLS applies, and token columns aren't selectable.
  const supabase = await createClient();
  // Filtering by collection needs an inner join on the membership table.
  const membership = filters.collection ? "collection_reels!inner(collection_id)" : "collection_reels(collection_id)";
  let reelsQuery = supabase
    .from("reels")
    .select(
      `id, drive_file_id, file_name, mime_type, media_kind, size_bytes, duration_ms, width, height, status, status_detail, validation, drive_removed_at, created_at, tags, notes, publications(id, platform, status, scheduled_at, permalink, last_error), generated_content(hook, summary, is_selected), products(product_name, product_url), ${membership}`,
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (filters.q) {
    const p = likePattern(filters.q).replace(/[,()"]/g, " ");
    reelsQuery = reelsQuery.or(`file_name.ilike."${p}",notes.ilike."${p}"`);
  }
  if (filters.tag) reelsQuery = reelsQuery.contains("tags", [filters.tag]);
  if (filters.collection) reelsQuery = reelsQuery.eq("collection_reels.collection_id", filters.collection);
  if (filters.status) reelsQuery = reelsQuery.eq("status", filters.status);
  if (filters.kind) reelsQuery = reelsQuery.eq("media_kind", filters.kind);

  const [reelsRes, connectionRes, drive, collectionsRes, tagsRes] = await Promise.all([
    reelsQuery,
    supabase
      .from("integration_connections")
      .select("account_email, settings, connection_status, last_synced_at, last_error")
      .eq("provider", "google_drive")
      .maybeSingle(),
    Promise.resolve(getIntegrationStatus("google_drive")),
    supabase.from("collections").select("id, name, color, collection_reels(reel_id)").order("name"),
    supabase.from("reels").select("tags").filter("tags", "neq", "{}").limit(2000),
  ]);
  if (collectionsRes.error) throw new Error(`Could not load collections: ${collectionsRes.error.message}`);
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
    filters,
    collections: collectionsRes.data.map(
      (c): CollectionSummary => ({
        id: c.id,
        name: c.name,
        color: c.color as CollectionSummary["color"],
        count: c.collection_reels.length,
      }),
    ),
    allTags: [...new Set((tagsRes.data ?? []).flatMap((r) => r.tags))].sort(),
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
      tags: r.tags,
      notes: r.notes,
      collectionIds: r.collection_reels.map((c) => c.collection_id),
      product: r.products ? { name: r.products.product_name, url: r.products.product_url } : null,
    })),
  };
}
