/**
 * ⚠️ SAMPLE DATA — preview mode only.
 *
 * Used when Supabase is not configured (see getDataMode). Never mixed with
 * live data: the Reels Library shows <SampleDataBadge /> whenever it renders this.
 * Validation results come from the real validateReel() rules.
 */
import { validateReel } from "@/lib/drive/validation";
import type { ReelRow, ReelsLibraryData } from "@/types/reels";

const NOW = Date.parse("2026-12-02T09:00:00Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

type Sample = Omit<
  ReelRow,
  "id" | "validation" | "removedFromDrive" | "statusDetail" | "mediaKind" | "publications" | "caption" | "tags" | "notes" | "collectionIds" | "product"
> &
  Partial<Pick<ReelRow, "removedFromDrive" | "statusDetail" | "tags">>;

const SAMPLES: Sample[] = [
  { driveFileId: "sample-01", fileName: "wireless-earbuds-unboxing.mp4", mimeType: "video/mp4", sizeBytes: 38_400_000, durationMs: 28_000, width: 1080, height: 1920, status: "awaiting_approval", detectedAt: ago(12) },
  { driveFileId: "sample-02", fileName: "led-desk-lamp-review.mp4", mimeType: "video/mp4", sizeBytes: 52_100_000, durationMs: 41_500, width: 1080, height: 1920, status: "published", detectedAt: ago(95) },
  { driveFileId: "sample-03", fileName: "smartwatch-strap-swap.mov", mimeType: "video/quicktime", sizeBytes: 71_900_000, durationMs: 64_000, width: 1080, height: 1920, status: "content_generated", detectedAt: ago(140) },
  { driveFileId: "sample-04", fileName: "kitchen-blender-full-demo.mp4", mimeType: "video/mp4", sizeBytes: 182_000_000, durationMs: 154_000, width: 1080, height: 1920, status: "product_identified", detectedAt: ago(220) },
  { driveFileId: "sample-05", fileName: "phone-stand-landscape.mp4", mimeType: "video/mp4", sizeBytes: 24_800_000, durationMs: 22_000, width: 1920, height: 1080, status: "uploaded", detectedAt: ago(300) },
  { driveFileId: "sample-06", fileName: "travel-mug-teaser.mp4", mimeType: "video/mp4", sizeBytes: 3_100_000, durationMs: 2_400, width: 1080, height: 1920, status: "uploaded", detectedAt: ago(410) },
  { driveFileId: "sample-07", fileName: "backpack-walkthrough.mp4", mimeType: "video/mp4", sizeBytes: 44_000_000, durationMs: null, width: null, height: null, status: "uploaded", detectedAt: ago(2) },
  { driveFileId: "sample-08", fileName: "old-camera-bag-clip.mp4", mimeType: "video/mp4", sizeBytes: 30_200_000, durationMs: 33_000, width: 1080, height: 1920, status: "uploaded", detectedAt: ago(1_900), removedFromDrive: true },
];

export const sampleReelsLibrary: ReelsLibraryData = {
  mode: "preview",
  drive: {
    kind: "connected",
    accountEmail: "you@example.com",
    healthy: true,
    folder: { id: "sample-folder", name: "Ready to post (sample)" },
    lastSyncedAt: ago(1),
    lastError: null,
    scanQueued: false,
  },
  reels: SAMPLES.map((s, i) => ({
    id: `sample-reel-${i + 1}`,
    removedFromDrive: false,
    statusDetail: null,
    mediaKind: "video" as const,
    publications: [],
    caption: null,
    tags: [],
    notes: null,
    collectionIds: [],
    product: null,
    ...s,
    validation: validateReel(s, new Date(NOW)),
  })),
  total: SAMPLES.length,
  limit: 200,
  collections: [],
  allTags: [],
  filters: { q: "", tag: null, collection: null, status: null, kind: null },
  now: NOW,
};
