/** Drive v3 file fields ReelFlow requests (see FILE_FIELDS in lib/google/drive.ts). */
export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
  /** int64 as a decimal string; absent for Google Docs formats. */
  size?: string;
  createdTime?: string;
  modifiedTime?: string;
  hasThumbnail?: boolean;
  /** Absent until Drive finishes processing an upload. */
  videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string };
  imageMediaMetadata?: { width?: number; height?: number };
};

export type PlatformCheck = { ok: boolean; errors: string[]; warnings: string[] };

export type ReelValidation = {
  /** pending: Drive hasn't reported duration/dimensions yet. */
  status: "ok" | "issues" | "pending";
  checked_at: string;
  instagram: PlatformCheck;
  facebook: PlatformCheck;
};
