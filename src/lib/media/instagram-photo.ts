import "server-only";
import sharp from "sharp";
import { instagramPhotoCanvas, PHOTO_LIMITS } from "@/lib/drive/validation";

/**
 * Makes any supported photo postable on Instagram, whose API takes JPEG only,
 * 4:5 to 1.91:1, ≤ 8 MB. Runs on the fly in /api/media while Meta downloads
 * the file, so nothing is stored. Out-of-range photos are padded (never
 * cropped) with the image's dominant colour, so text near the edges of a
 * poster stays visible.
 */
export async function toInstagramJpeg(input: Buffer): Promise<Buffer> {
  // rotate() applies EXIF orientation so the canvas maths uses the upright size.
  const upright = await sharp(input, { failOn: "none" }).rotate().toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;
  const canvas = instagramPhotoCanvas(width, height);

  let image = sharp(upright.data);
  if (canvas.scale < 1) {
    image = image.resize(canvas.imageWidth, canvas.imageHeight);
  }
  if (canvas.padX > 0 || canvas.padY > 0) {
    const { dominant } = await sharp(upright.data).stats();
    image = sharp(await image.toBuffer()).extend({
      left: Math.floor(canvas.padX / 2),
      right: Math.ceil(canvas.padX / 2),
      top: Math.floor(canvas.padY / 2),
      bottom: Math.ceil(canvas.padY / 2),
      background: { r: dominant.r, g: dominant.g, b: dominant.b, alpha: 1 },
    });
  }

  // flatten: transparent PNG areas become white instead of black.
  for (const quality of [92, 85, 75]) {
    const out = await image.clone().flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
    if (out.length <= PHOTO_LIMITS.instagram.maxBytes) return out;
  }
  throw new Error("Could not make the photo small enough for Instagram");
}
