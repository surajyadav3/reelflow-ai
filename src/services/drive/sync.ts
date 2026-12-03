import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { planChanges, planFullScan, type KnownReel, type SyncPlan } from "@/lib/drive/plan";
import type { DriveFile } from "@/lib/drive/types";
import { mediaMetaFromDrive, validateMedia } from "@/lib/drive/validation";
import { DriveApiError, type DriveClient } from "@/lib/google/drive";
import { logActivity } from "@/services/activity";
import { getDriveClient, updateDriveSettings, type DriveConnection } from "@/services/drive/connection";
import type { Database, Json, TablesInsert } from "@/types/database";

type Db = SupabaseClient<Database>;

/** Injectable for tests; production code always uses getDriveClient(). */
export type DriveHandle = {
  client: Pick<DriveClient, "listFolderMedia" | "getStartPageToken" | "listChanges" | "getFile">;
  connection: DriveConnection;
};

export type SyncResult = { added: number; updated: number; removed: number; skipped?: string };

/** Drive metadata → reels columns (+ validation). */
export function reelColumnsFromDrive(file: DriveFile) {
  const meta = mediaMetaFromDrive(file);
  return {
    file_name: file.name.slice(0, 500) || "Untitled",
    media_kind: meta.kind,
    mime_type: file.mimeType,
    size_bytes: meta.sizeBytes,
    duration_ms: meta.durationMs,
    width: meta.width,
    height: meta.height,
    drive_created_at: file.createdTime ?? null,
    validation: validateMedia(meta) as unknown as Json,
    drive_removed_at: null,
  } satisfies Partial<TablesInsert<"reels">>;
}

async function loadKnown(supabase: Db, driveFileIds?: string[]): Promise<Map<string, KnownReel>> {
  const known = new Map<string, KnownReel>();
  if (driveFileIds && driveFileIds.length === 0) return known;
  const chunks = driveFileIds
    ? Array.from({ length: Math.ceil(driveFileIds.length / 200) }, (_, i) =>
        driveFileIds.slice(i * 200, i * 200 + 200),
      )
    : [null];
  for (const chunk of chunks) {
    let query = supabase.from("reels").select("drive_file_id, drive_removed_at");
    if (chunk) query = query.in("drive_file_id", chunk);
    const { data, error } = await query;
    if (error) throw new Error(`Could not load Reels: ${error.message}`);
    for (const row of data) {
      known.set(row.drive_file_id, { driveFileId: row.drive_file_id, removed: !!row.drive_removed_at });
    }
  }
  return known;
}

async function applyPlan(supabase: Db, plan: SyncPlan): Promise<SyncResult> {
  let added = 0;

  if (plan.insert.length > 0) {
    const rows = plan.insert.map((file) => ({
      drive_file_id: file.id,
      status: "uploaded" as const,
      ...reelColumnsFromDrive(file),
    }));
    // ignoreDuplicates: a concurrent sync may have inserted the same file.
    const { data, error } = await supabase
      .from("reels")
      .upsert(rows, { onConflict: "drive_file_id", ignoreDuplicates: true })
      .select("id, drive_file_id, file_name, validation");
    if (error) throw new Error(`Could not save new Reels: ${error.message}`);
    added = data.length;

    for (const reel of data) {
      const status = (reel.validation as { status?: string } | null)?.status;
      if (status === "pending") await enqueueMetadataRefresh(supabase, reel.drive_file_id);
    }
    if (added > 0) {
      await logActivity(supabase, {
        level: "success",
        event: "drive.reels_detected",
        message: added === 1 ? `New Reel detected: ${data[0]?.file_name}` : `${added} new Reels detected`,
        reel_id: added === 1 ? data[0]?.id : null,
        metadata: { detail: "From the watched Google Drive folder" },
      });
    }
  }

  // Bulk refresh of Drive metadata. `status` is deliberately not included, so
  // re-scanning never resets where a Reel is in the pipeline.
  for (let i = 0; i < plan.update.length; i += 500) {
    const rows = plan.update
      .slice(i, i + 500)
      .map((file) => ({ drive_file_id: file.id, ...reelColumnsFromDrive(file) }));
    const { error } = await supabase.from("reels").upsert(rows, { onConflict: "drive_file_id" });
    if (error) throw new Error(`Could not update Reels: ${error.message}`);
  }

  if (plan.markRemoved.length > 0) {
    const { data, error } = await supabase
      .from("reels")
      .update({ drive_removed_at: new Date().toISOString() })
      .in("drive_file_id", plan.markRemoved)
      .is("drive_removed_at", null)
      .select("id, file_name");
    if (error) throw new Error(`Could not mark removed Reels: ${error.message}`);
    if (data.length > 0) {
      await logActivity(supabase, {
        level: "warning",
        event: "drive.reels_removed",
        message:
          data.length === 1
            ? `Reel no longer in the Drive folder: ${data[0]?.file_name}`
            : `${data.length} Reels no longer in the Drive folder`,
        reel_id: data.length === 1 ? data[0]?.id : null,
        metadata: { detail: "Trashed, deleted or moved out of the watched folder" },
      });
    }
  }

  return { added, updated: plan.update.length, removed: plan.markRemoved.length };
}

async function enqueueMetadataRefresh(supabase: Db, driveFileId: string) {
  const { error } = await supabase.rpc("enqueue_job", {
    p_type: "drive.metadata",
    p_payload: { driveFileId },
    p_run_at: new Date(Date.now() + 2 * 60_000).toISOString(),
    p_dedupe_key: `drive.metadata:${driveFileId}`,
    p_max_attempts: 8,
  });
  if (error) console.error("[drive] could not queue metadata refresh", error.message);
}

async function recordSuccess(supabase: Db) {
  await supabase
    .from("integration_connections")
    .update({ last_synced_at: new Date().toISOString(), last_error: null })
    .eq("provider", "google_drive");
}

/** Full listing of the watched folder; also used right after choosing a folder. */
export async function runFullScan(
  supabase: Db,
  signal?: AbortSignal,
  drive?: DriveHandle,
): Promise<SyncResult> {
  const { client, connection } = drive ?? (await getDriveClient(supabase, signal));
  const folderId = connection.settings.folder_id;
  if (!folderId) return { added: 0, updated: 0, removed: 0, skipped: "No folder selected" };

  const listed = await client.listFolderMedia(folderId);
  const plan = planFullScan(listed, await loadKnown(supabase));
  const result = await applyPlan(supabase, plan);
  await recordSuccess(supabase);
  return result;
}

/** Incremental sync from the Drive changes feed (every tick). */
export async function runChangesSync(
  supabase: Db,
  signal?: AbortSignal,
  drive?: DriveHandle,
): Promise<SyncResult> {
  const handle = drive ?? (await getDriveClient(supabase, signal));
  const { client, connection } = handle;
  const { folder_id: folderId, changes_page_token: pageToken } = connection.settings;
  if (!folderId) return { added: 0, updated: 0, removed: 0, skipped: "No folder selected" };
  if (!pageToken) return resetAndScan(supabase, handle, signal);

  let feed;
  try {
    feed = await client.listChanges(pageToken);
  } catch (err) {
    // An expired/invalid page token: start over with a full scan.
    if (err instanceof DriveApiError && (err.status === 400 || err.status === 404 || err.status === 410)) {
      return resetAndScan(supabase, handle, signal);
    }
    throw err;
  }

  const relevantIds = feed.changes.map((c) => c.fileId);
  const plan = planChanges(feed.changes, folderId, await loadKnown(supabase, relevantIds));
  const result = await applyPlan(supabase, plan);
  // Save the token only after the batch is applied, so nothing is skipped.
  await updateDriveSettings(supabase, { changes_page_token: feed.newStartPageToken });
  await recordSuccess(supabase);
  return result;
}

async function resetAndScan(supabase: Db, drive: DriveHandle, signal?: AbortSignal) {
  // Take the token first: changes during the scan are replayed next tick.
  const token = await drive.client.getStartPageToken();
  const result = await runFullScan(supabase, signal, drive);
  await updateDriveSettings(supabase, { changes_page_token: token });
  return result;
}

/** Re-read one file's metadata (Drive may still be processing an upload). */
export async function refreshReelMetadata(
  supabase: Db,
  driveFileId: string,
  signal?: AbortSignal,
): Promise<"updated" | "pending" | "gone"> {
  const { client } = await getDriveClient(supabase, signal);
  let file: DriveFile;
  try {
    file = await client.getFile(driveFileId);
  } catch (err) {
    if (err instanceof DriveApiError && err.status === 404) return "gone";
    throw err;
  }
  const columns = reelColumnsFromDrive(file);
  const { error } = await supabase.from("reels").update(columns).eq("drive_file_id", driveFileId);
  if (error) throw new Error(`Could not update Reel: ${error.message}`);
  return (columns.validation as { status: string }).status === "pending" ? "pending" : "updated";
}
