import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { toInstagramJpeg } from "@/lib/media/instagram-photo";

const png = (width: number, height: number, alpha = false) =>
  sharp({
    create: { width, height, channels: alpha ? 4 : 3, background: alpha ? { r: 200, g: 30, b: 30, alpha: 0.5 } : { r: 20, g: 120, b: 200 } },
  })
    .png()
    .toBuffer();

describe("toInstagramJpeg", () => {
  it("turns a tall PNG poster into a 4:5 JPEG ≤ 1440 px wide, keeping the whole image", async () => {
    const out = await toInstagramJpeg(await png(2304, 3200));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBeLessThanOrEqual(1440);
    expect(meta.width! / meta.height!).toBeGreaterThanOrEqual(0.8);
    expect(meta.width! / meta.height!).toBeLessThan(0.802);
    expect(out.length).toBeLessThanOrEqual(8_000_000);
  });

  it("pads a panorama to 1.91:1 and flattens transparency", async () => {
    const out = await toInstagramJpeg(await png(3000, 800, true));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.hasAlpha).toBe(false);
    expect(meta.width! / meta.height!).toBeLessThanOrEqual(1.91);
    expect(meta.width! / meta.height!).toBeGreaterThan(1.9);
  });

  it("leaves an in-range photo's shape alone", async () => {
    const meta = await sharp(await toInstagramJpeg(await png(1080, 1350))).metadata();
    expect([meta.width, meta.height]).toEqual([1080, 1350]);
  });
});
