import { describe, expect, it } from "vitest";
import { planChanges, planFullScan, type KnownReel } from "@/lib/drive/plan";
import type { DriveFile } from "@/lib/drive/types";

const FOLDER = "folder123456";
const video = (id: string, extra: Partial<DriveFile> = {}): DriveFile => ({
  id,
  name: `${id}.mp4`,
  mimeType: "video/mp4",
  parents: [FOLDER],
  ...extra,
});
const known = (...entries: [string, boolean][]) =>
  new Map<string, KnownReel>(entries.map(([id, removed]) => [id, { driveFileId: id, removed }]));

describe("planChanges", () => {
  it("inserts new videos in the folder and ignores everything else", () => {
    const plan = planChanges(
      [
        { fileId: "new1", removed: false, file: video("new1") },
        { fileId: "doc1", removed: false, file: video("doc1", { mimeType: "application/pdf" }) },
        { fileId: "elsewhere", removed: false, file: video("elsewhere", { parents: ["other"] }) },
        { fileId: "gone-unknown", removed: true },
      ],
      FOLDER,
      known(),
    );
    expect(plan.insert.map((f) => f.id)).toEqual(["new1"]);
    expect(plan.update).toEqual([]);
    expect(plan.markRemoved).toEqual([]);
  });

  it("marks known videos removed when trashed, deleted or moved out", () => {
    const plan = planChanges(
      [
        { fileId: "a", removed: false, file: video("a", { trashed: true }) },
        { fileId: "b", removed: true },
        { fileId: "c", removed: false, file: video("c", { parents: ["other"] }) },
        { fileId: "d", removed: true }, // already marked: no-op
      ],
      FOLDER,
      known(["a", false], ["b", false], ["c", false], ["d", true]),
    );
    expect(plan.markRemoved.sort()).toEqual(["a", "b", "c"]);
  });

  it("restores a removed video that comes back, and uses the latest change per file", () => {
    const plan = planChanges(
      [
        { fileId: "a", removed: true },
        { fileId: "a", removed: false, file: video("a") },
      ],
      FOLDER,
      known(["a", true]),
    );
    expect(plan.update.map((f) => f.id)).toEqual(["a"]);
    expect(plan.markRemoved).toEqual([]);
  });
});

describe("planFullScan", () => {
  it("inserts new, updates known and marks the missing as removed", () => {
    const plan = planFullScan(
      [video("keep"), video("new")],
      known(["keep", false], ["missing", false], ["already-removed", true]),
    );
    expect(plan.insert.map((f) => f.id)).toEqual(["new"]);
    expect(plan.update.map((f) => f.id)).toEqual(["keep"]);
    expect(plan.markRemoved).toEqual(["missing"]);
  });
});
