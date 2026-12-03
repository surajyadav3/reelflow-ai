import "server-only";
import type { DriveFile } from "@/lib/drive/types";

/**
 * Minimal Google Drive v3 REST client (fetch only — no googleapis package).
 * Only metadata is requested here; video bytes are streamed in Phase 4.
 */
const API = "https://www.googleapis.com/drive/v3";
export const FOLDER_MIME = "application/vnd.google-apps.folder";

const FILE_FIELDS =
  "id,name,mimeType,parents,trashed,size,createdTime,modifiedTime,hasThumbnail,videoMediaMetadata(width,height,durationMillis),imageMediaMetadata(width,height)";

export class DriveApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason: string | null,
  ) {
    super(message);
    this.name = "DriveApiError";
  }
  /** Rate limits and server errors are worth retrying with backoff. */
  get retryable() {
    return (
      this.status >= 500 ||
      this.status === 429 ||
      this.reason === "rateLimitExceeded" ||
      this.reason === "userRateLimitExceeded"
    );
  }
}

type FetchLike = typeof fetch;

export class DriveClient {
  constructor(
    private readonly accessToken: string,
    private readonly signal?: AbortSignal,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${API}${path}?${new URLSearchParams(params)}`;
    const res = await this.fetchImpl(url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      signal: this.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string; errors?: { reason?: string }[] };
      } | null;
      const reason = body?.error?.errors?.[0]?.reason ?? null;
      throw new DriveApiError(
        `Drive API ${res.status}: ${body?.error?.message ?? res.statusText}`,
        res.status,
        reason,
      );
    }
    return (await res.json()) as T;
  }

  getFile(fileId: string, fields = FILE_FIELDS): Promise<DriveFile> {
    return this.get(`/files/${encodeURIComponent(fileId)}`, { fields, supportsAllDrives: "true" });
  }

  /** Every non-trashed video and photo directly inside the folder. */
  async listFolderMedia(folderId: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const page = await this.get<{ files: DriveFile[]; nextPageToken?: string }>("/files", {
        q: `'${folderId.replaceAll("'", "\\'")}' in parents and trashed = false and (mimeType contains 'video/' or mimeType contains 'image/')`,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        pageSize: "200",
        orderBy: "createdTime desc",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        ...(pageToken ? { pageToken } : {}),
      });
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  async getStartPageToken(): Promise<string> {
    const res = await this.get<{ startPageToken: string }>("/changes/startPageToken", {
      supportsAllDrives: "true",
    });
    return res.startPageToken;
  }

  /** All changes since pageToken, plus the token to resume from next time. */
  async listChanges(pageToken: string): Promise<{ changes: DriveChange[]; newStartPageToken: string }> {
    const changes: DriveChange[] = [];
    let token: string | undefined = pageToken;
    while (token) {
      const page: {
        changes: DriveChange[];
        nextPageToken?: string;
        newStartPageToken?: string;
      } = await this.get("/changes", {
        pageToken: token,
        fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FILE_FIELDS}))`,
        pageSize: "1000",
        includeRemoved: "true",
        restrictToMyDrive: "false",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        spaces: "drive",
      });
      changes.push(...page.changes);
      if (page.newStartPageToken) return { changes, newStartPageToken: page.newStartPageToken };
      token = page.nextPageToken;
    }
    throw new DriveApiError("Drive changes feed ended without a new start token", 500, null);
  }

  /**
   * The file's bytes (alt=media), optionally a byte range. Returned unread so
   * the caller can stream it straight through — nothing is buffered or stored.
   */
  async fetchMedia(fileId: string, range?: string | null): Promise<Response> {
    const url = new URL(`${API}/files/${encodeURIComponent(fileId)}`);
    url.searchParams.set("alt", "media");
    url.searchParams.set("supportsAllDrives", "true");
    const headers: Record<string, string> = { Authorization: `Bearer ${this.accessToken}` };
    if (range) headers.Range = range;
    const res = await this.fetchImpl(url, { headers, signal: this.signal, cache: "no-store" });
    if (!res.ok && res.status !== 206) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
      throw new DriveApiError(
        body?.error?.message ?? `Drive download failed (HTTP ${res.status})`,
        res.status,
        body?.error?.errors?.[0]?.reason ?? null,
      );
    }
    return res;
  }

  /** Thumbnail bytes (thumbnailLink is short-lived and needs the same auth). */
  async fetchThumbnail(fileId: string, size = 480): Promise<Response | null> {
    const { thumbnailLink } = await this.get<{ thumbnailLink?: string }>(
      `/files/${encodeURIComponent(fileId)}`,
      { fields: "thumbnailLink", supportsAllDrives: "true" },
    );
    if (!thumbnailLink) return null;
    const url = thumbnailLink.replace(/=s\d+$/, `=s${size}`);
    const res = await this.fetchImpl(url, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
      signal: this.signal,
      cache: "no-store",
    });
    return res.ok ? res : null;
  }
}

export type DriveChange = { fileId: string; removed: boolean; file?: DriveFile };
