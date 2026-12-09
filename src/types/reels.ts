import type { ReelValidation } from "@/lib/drive/types";
import type { DataMode } from "@/lib/env";
import type { ReelStatus } from "@/types/domain";

export type ReelPublication = {
  id: string;
  platform: "instagram" | "facebook";
  status: "draft" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  scheduledAt: string | null;
  permalink: string | null;
  lastError: string | null;
};

export type ReelRow = {
  id: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  mediaKind: "video" | "image";
  publications: ReelPublication[];
  /** Selected AI caption, if any. */
  caption: { hook: string | null; summary: string | null } | null;
  sizeBytes: number | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  status: ReelStatus;
  statusDetail: string | null;
  validation: ReelValidation | null;
  removedFromDrive: boolean;
  detectedAt: string;
  /** Content library (organising only — never posted). */
  tags: string[];
  notes: string | null;
  collectionIds: string[];
  product: { name: string; url: string } | null;
};

export type CollectionSummary = {
  id: string;
  name: string;
  color: "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky" | "violet";
  count: number;
};

export type LibraryFilters = {
  q: string;
  tag: string | null;
  collection: string | null;
  status: ReelStatus | null;
  kind: "video" | "image" | null;
};

export type DriveSource =
  | { kind: "awaiting_configuration"; missingEnv: string[] }
  | { kind: "not_connected" }
  | {
      kind: "connected";
      accountEmail: string | null;
      healthy: boolean;
      folder: { id: string; name: string } | null;
      lastSyncedAt: string | null;
      lastError: string | null;
      scanQueued: boolean;
    };

export type ReelsLibraryData = {
  mode: DataMode;
  drive: DriveSource;
  reels: ReelRow[];
  /** All Reels, including any beyond the displayed page. */
  total: number;
  limit: number;
  collections: CollectionSummary[];
  /** Every tag in use, for the filter and suggestions. */
  allTags: string[];
  filters: LibraryFilters;
  /** Reference time for relative labels (fixed for sample data). */
  now: number;
};
