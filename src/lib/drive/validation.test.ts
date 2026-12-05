import { describe, expect, it } from "vitest";
import { instagramPhotoCanvas, mediaMetaFromDrive, validateImage, validateMedia, validateReel, type VideoMeta } from "@/lib/drive/validation";

const reel = (overrides: Partial<VideoMeta> = {}): VideoMeta => ({
  mimeType: "video/mp4",
  sizeBytes: 40_000_000,
  durationMs: 30_000,
  width: 1080,
  height: 1920,
  ...overrides,
});

describe("validateReel", () => {
  it("accepts a standard 1080×1920, 30s MP4 on both platforms", () => {
    const v = validateReel(reel());
    expect(v.status).toBe("ok");
    expect(v.instagram).toEqual({ ok: true, errors: [], warnings: [] });
    expect(v.facebook).toEqual({ ok: true, errors: [], warnings: [] });
  });

  it("flags Facebook only when longer than 90s (Instagram allows 15 min)", () => {
    const v = validateReel(reel({ durationMs: 120_000 }));
    expect(v.status).toBe("issues");
    expect(v.instagram.ok).toBe(true);
    expect(v.facebook.ok).toBe(false);
    expect(v.facebook.errors[0]).toMatch(/90s/);
  });

  it("allows exactly 90s on Facebook and 15 min on Instagram", () => {
    expect(validateReel(reel({ durationMs: 90_000 })).facebook.ok).toBe(true);
    expect(validateReel(reel({ durationMs: 900_000 })).instagram.ok).toBe(true);
    expect(validateReel(reel({ durationMs: 900_001 })).instagram.ok).toBe(false);
  });

  it("rejects clips under 3s on both", () => {
    const v = validateReel(reel({ durationMs: 2_400 }));
    expect(v.instagram.ok).toBe(false);
    expect(v.facebook.ok).toBe(false);
  });

  it("rejects files over 300 MB for Instagram", () => {
    expect(validateReel(reel({ sizeBytes: 300_000_000 })).instagram.ok).toBe(true);
    const v = validateReel(reel({ sizeBytes: 300_000_001 }));
    expect(v.instagram.errors[0]).toMatch(/300 MB/);
    expect(v.facebook.ok).toBe(true); // no documented FB size limit
  });

  it("rejects unsupported containers for Instagram; warns MOV on Facebook", () => {
    expect(validateReel(reel({ mimeType: "video/webm" })).instagram.ok).toBe(false);
    const mov = validateReel(reel({ mimeType: "video/quicktime" }));
    expect(mov.instagram.ok).toBe(true);
    expect(mov.facebook.ok).toBe(true);
    expect(mov.facebook.warnings[0]).toMatch(/MP4/);
  });

  it("landscape 16:9 is allowed but warned; 4K vertical is too wide for Instagram", () => {
    const landscape = validateReel(reel({ width: 1920, height: 1080 }));
    expect(landscape.instagram.ok).toBe(true);
    expect(landscape.facebook.ok).toBe(true);
    expect(landscape.instagram.warnings[0]).toMatch(/9:16/);

    const uhd = validateReel(reel({ width: 2160, height: 3840 }));
    expect(uhd.instagram.ok).toBe(false);
    expect(uhd.facebook.ok).toBe(true);
  });

  it("rejects ultra-wide for Facebook and low resolution", () => {
    expect(validateReel(reel({ width: 2560, height: 1080 })).facebook.ok).toBe(false);
    expect(validateReel(reel({ width: 480, height: 854 })).facebook.errors.join()).toMatch(/540×960/);
  });

  it("is pending while Drive hasn't reported video metadata", () => {
    const v = validateReel(reel({ durationMs: null, width: null, height: null }));
    expect(v.status).toBe("pending");
    // A known-bad attribute still reports issues immediately.
    expect(validateReel(reel({ durationMs: null, mimeType: "video/webm" })).status).toBe("issues");
  });
});

describe("mediaMetaFromDrive", () => {
  it("parses Drive's string numbers and treats missing metadata as null", () => {
    expect(
      mediaMetaFromDrive({
        id: "x",
        name: "a.mp4",
        mimeType: "video/mp4",
        size: "12345",
        videoMediaMetadata: { width: 1080, height: 1920, durationMillis: "30500" },
      }),
    ).toEqual({ kind: "video", mimeType: "video/mp4", sizeBytes: 12345, durationMs: 30500, width: 1080, height: 1920 });
    expect(mediaMetaFromDrive({ id: "x", name: "a.mp4", mimeType: "video/mp4" })).toEqual({
      kind: "video",
      mimeType: "video/mp4",
      sizeBytes: null,
      durationMs: null,
      width: null,
      height: null,
    });
  });
});

describe("photos", () => {
  const photo = (o: Partial<VideoMeta> = {}): VideoMeta => ({
    mimeType: "image/jpeg",
    sizeBytes: 2_000_000,
    durationMs: null,
    width: 1080,
    height: 1350,
    ...o,
  });

  it("accepts a 4:5 JPEG on both platforms", () => {
    expect(validateImage(photo()).status).toBe("ok");
  });

  it("PNG is converted for Instagram (a warning, not an error); HEIC fails both", () => {
    const png = validateImage(photo({ mimeType: "image/png", sizeBytes: 500_000 }));
    expect(png.instagram.ok).toBe(true);
    expect(png.instagram.warnings[0]).toMatch(/converted to JPEG/);
    expect(png.facebook.ok).toBe(true);
    const heic = validateImage(photo({ mimeType: "image/heic" }));
    expect(heic.instagram.ok).toBe(false);
    expect(heic.facebook.ok).toBe(false);
  });

  it("resizes big photos for Instagram; enforces 10 MB on Facebook", () => {
    const big = validateImage(photo({ sizeBytes: 9_000_000 }));
    expect(big.instagram.ok).toBe(true);
    expect(big.instagram.warnings[0]).toMatch(/resized/);
    expect(big.facebook.ok).toBe(true);
    expect(validateImage(photo({ sizeBytes: 11_000_000 })).facebook.ok).toBe(false);
  });

  it("photos outside 4:5–1.91:1 get borders for Instagram instead of failing", () => {
    const tall = validateImage(photo({ width: 1080, height: 1920 }));
    expect(tall.instagram.ok).toBe(true);
    expect(tall.instagram.warnings[0]).toMatch(/4:5/);
    expect(tall.facebook.ok).toBe(true);
    const square = validateImage(photo({ width: 1080, height: 1080 }));
    expect(square.instagram.warnings).toEqual([]);
    expect(validateImage(photo({ width: 3000, height: 1000 })).instagram.warnings[0]).toMatch(/1\.91:1/);
  });

  it("plans an Instagram canvas: ≤ 1440 wide, padded to 4:5 or 1.91:1, never cropped", () => {
    const poster = instagramPhotoCanvas(2304, 3200);
    expect(poster.width).toBeLessThanOrEqual(1440);
    expect(poster.width / poster.height).toBeGreaterThanOrEqual(0.8);
    expect(poster.width / poster.height).toBeLessThan(0.802);
    expect(poster.imageHeight).toBe(poster.height); // tall: borders left and right only
    expect(poster.padX).toBeGreaterThan(0);
    const wide = instagramPhotoCanvas(3000, 1000);
    expect(wide.width / wide.height).toBeLessThanOrEqual(1.91);
    expect(wide.padX).toBe(0);
    expect(instagramPhotoCanvas(1080, 1350)).toMatchObject({ width: 1080, height: 1350, padX: 0, padY: 0, scale: 1 });
  });

  it("dispatches by kind and reads image metadata from Drive", () => {
    const meta = mediaMetaFromDrive({
      id: "p",
      name: "a.jpg",
      mimeType: "image/jpeg",
      size: "1000",
      imageMediaMetadata: { width: 1080, height: 1080 },
    });
    expect(meta).toMatchObject({ kind: "image", width: 1080, height: 1080, durationMs: null });
    expect(validateMedia(meta).status).toBe("ok");
    expect(validateMedia({ ...meta, width: null, height: null }).status).toBe("pending");
  });
});
