/**
 * Drive sync against the real database (Supabase from .env.local) with a fake
 * Google Drive. Run: npm run test:live
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DriveFile } from "@/lib/drive/types";
import type { DriveChange } from "@/lib/google/drive";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DriveConnection } from "@/services/drive/connection";
import { runChangesSync, runFullScan, type DriveHandle } from "@/services/drive/sync";

const PREFIX = "livetest-";
const FOLDER = `${PREFIX}folder0001`;
const started = new Date().toISOString();
const supabase = createAdminClient();

const file = (n: number, extra: Partial<DriveFile> = {}): DriveFile => ({
  id: `${PREFIX}file000${n}`,
  name: `${PREFIX}video-${n}.mp4`,
  mimeType: "video/mp4",
  parents: [FOLDER],
  size: "40000000",
  createdTime: started,
  videoMediaMetadata: { width: 1080, height: 1920, durationMillis: "30000" },
  ...extra,
});

let listing: DriveFile[] = [];
let changes: DriveChange[] = [];
let nextToken = "token-2";

const fakeDrive = async (): Promise<DriveHandle> => {
  const { data } = await supabase
    .from("integration_connections")
    .select("settings")
    .eq("provider", "google_drive")
    .single();
  return {
    connection: {
      id: "test",
      accountEmail: "livetest@example.com",
      status: "connected",
      settings: data?.settings as DriveConnection["settings"],
      lastSyncedAt: null,
      lastError: null,
    },
    client: {
      listFolderMedia: async () => listing,
      getStartPageToken: async () => "token-start",
      listChanges: async () => ({ changes, newStartPageToken: nextToken }),
      getFile: async (id: string) => {
        const found = listing.find((f) => f.id === id);
        if (!found) throw new Error("not found");
        return found;
      },
    },
  };
};

const reels = async () => {
  const { data, error } = await supabase
    .from("reels")
    .select("drive_file_id, status, validation, drive_removed_at, duration_ms")
    .like("drive_file_id", `${PREFIX}%`)
    .order("drive_file_id");
  if (error) throw error;
  return data;
};

let skip = false;

beforeAll(async () => {
  const { data } = await supabase
    .from("integration_connections")
    .select("id")
    .eq("provider", "google_drive")
    .maybeSingle();
  // Never touch a real Drive connection.
  if (data) {
    skip = true;
    return;
  }
  const { error } = await supabase.from("integration_connections").insert({
    provider: "google_drive",
    account_email: "livetest@example.com",
    settings: { folder_id: FOLDER, folder_name: "Live test", changes_page_token: "token-1" },
  });
  if (error) throw error;
});

afterAll(async () => {
  if (skip) return;
  await supabase.from("reels").delete().like("drive_file_id", `${PREFIX}%`);
  await supabase.from("jobs").delete().like("dedupe_key", `drive.metadata:${PREFIX}%`);
  await supabase.from("activity_log").delete().like("event", "drive.%").gte("created_at", started);
  await supabase.from("integration_connections").delete().eq("account_email", "livetest@example.com");
});

describe("Drive sync (live database, fake Drive)", () => {
  it("full scan inserts videos with validation and queues pending metadata", async () => {
    if (skip) return;
    listing = [
      file(1),
      file(2, { videoMediaMetadata: { width: 1080, height: 1920, durationMillis: "120000" } }),
      file(3, { videoMediaMetadata: undefined }),
    ];
    const result = await runFullScan(supabase, undefined, await fakeDrive());
    expect(result).toMatchObject({ added: 3, updated: 0, removed: 0 });

    const rows = await reels();
    expect(rows.map((r) => (r.validation as { status: string }).status)).toEqual(["ok", "issues", "pending"]);
    expect(rows.every((r) => r.status === "uploaded")).toBe(true);

    const { data: jobs } = await supabase
      .from("jobs")
      .select("type, status")
      .eq("dedupe_key", `drive.metadata:${PREFIX}file0003`);
    expect(jobs).toEqual([{ type: "drive.metadata", status: "queued" }]);
  });

  it("re-scanning doesn't duplicate or reset pipeline status", async () => {
    if (skip) return;
    await supabase.from("reels").update({ status: "processing" }).eq("drive_file_id", `${PREFIX}file0001`);
    const result = await runFullScan(supabase, undefined, await fakeDrive());
    expect(result).toMatchObject({ added: 0, updated: 3, removed: 0 });
    const rows = await reels();
    expect(rows).toHaveLength(3);
    expect(rows[0]?.status).toBe("processing");
  });

  it("changes feed adds, removes, restores and advances the page token", async () => {
    if (skip) return;
    listing = [file(2), file(3), file(4)];
    changes = [
      { fileId: `${PREFIX}file0001`, removed: false, file: file(1, { trashed: true }) },
      { fileId: `${PREFIX}file0004`, removed: false, file: file(4) },
      { fileId: `${PREFIX}file0099`, removed: false, file: file(99, { parents: ["someone-else"] }) },
    ];
    const result = await runChangesSync(supabase, undefined, await fakeDrive());
    expect(result).toMatchObject({ added: 1, removed: 1 });

    const rows = await reels();
    expect(rows.map((r) => r.drive_file_id)).toEqual([1, 2, 3, 4].map((n) => `${PREFIX}file000${n}`));
    expect(rows[0]?.drive_removed_at).not.toBeNull();

    const { data } = await supabase
      .from("integration_connections")
      .select("settings, last_synced_at")
      .eq("provider", "google_drive")
      .single();
    expect((data?.settings as { changes_page_token: string }).changes_page_token).toBe("token-2");
    expect(data?.last_synced_at).not.toBeNull();

    // The file comes back from the trash.
    changes = [{ fileId: `${PREFIX}file0001`, removed: false, file: file(1) }];
    nextToken = "token-3";
    await runChangesSync(supabase, undefined, await fakeDrive());
    expect((await reels())[0]?.drive_removed_at).toBeNull();
  });

  it("logs detection and removal in the activity feed", async () => {
    if (skip) return;
    const { data } = await supabase
      .from("activity_log")
      .select("event")
      .like("event", "drive.%")
      .gte("created_at", started);
    const events = new Set(data?.map((r) => r.event));
    expect(events.has("drive.reels_detected")).toBe(true);
    expect(events.has("drive.reels_removed")).toBe(true);
  });
});
