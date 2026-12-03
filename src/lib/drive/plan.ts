import type { DriveFile } from "@/lib/drive/types";

/** What ReelFlow already knows about a Drive file. */
export type KnownReel = { driveFileId: string; removed: boolean };

export type SyncPlan = {
  /** New videos/photos in the folder → insert. */
  insert: DriveFile[];
  /** Known videos still (or again) in the folder → refresh metadata, clear "removed". */
  update: DriveFile[];
  /** Known videos trashed, deleted or moved out → mark removed (rows are kept). */
  markRemoved: string[];
};

export type DriveChangeLike = { fileId: string; removed: boolean; file?: DriveFile };

export function isWatchedMedia(file: DriveFile | undefined, folderId: string): file is DriveFile {
  return (
    !!file &&
    !file.trashed &&
    (file.mimeType.startsWith("video/") || file.mimeType.startsWith("image/")) &&
    (file.parents ?? []).includes(folderId)
  );
}

/** Incremental: apply a batch from the Drive changes feed. */
export function planChanges(
  changes: DriveChangeLike[],
  folderId: string,
  known: Map<string, KnownReel>,
): SyncPlan {
  // The feed can list one file several times; the last entry wins.
  const latest = new Map<string, DriveChangeLike>();
  for (const change of changes) latest.set(change.fileId, change);

  const plan: SyncPlan = { insert: [], update: [], markRemoved: [] };
  for (const change of latest.values()) {
    const existing = known.get(change.fileId);
    if (!change.removed && isWatchedMedia(change.file, folderId)) {
      if (existing) plan.update.push(change.file);
      else plan.insert.push(change.file);
    } else if (existing && !existing.removed) {
      plan.markRemoved.push(change.fileId);
    }
  }
  return plan;
}

/** Full reconciliation: the folder listing is the source of truth. */
export function planFullScan(listed: DriveFile[], known: Map<string, KnownReel>): SyncPlan {
  const plan: SyncPlan = { insert: [], update: [], markRemoved: [] };
  const present = new Set<string>();
  for (const file of listed) {
    present.add(file.id);
    if (known.has(file.id)) plan.update.push(file);
    else plan.insert.push(file);
  }
  for (const reel of known.values()) {
    if (!reel.removed && !present.has(reel.driveFileId)) plan.markRemoved.push(reel.driveFileId);
  }
  return plan;
}
