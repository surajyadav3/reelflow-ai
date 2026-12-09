/** Content-library tags and file-name hints — pure (unit tested). */

export const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;

/**
 * "Summer Sale, #red  shoes" → ["summer-sale", "red-shoes"]: commas separate
 * tags, spaces inside a tag become dashes. Lower-cased, deduplicated, at most 20.
 */
export function normaliseTags(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[,\n]/);
  const seen = new Set<string>();
  for (const part of parts) {
    const tag = part
      .normalize("NFKC")
      .toLowerCase()
      .replace(/^#+/, "")
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, MAX_TAG_LENGTH);
    if (tag) seen.add(tag);
    if (seen.size >= MAX_TAGS) break;
  }
  return [...seen];
}

/** "red-sneakers_v2 FINAL.mp4" → "red sneakers v2 final" — the text to match products against. */
export function fileNameHint(fileName: string): string {
  return fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .replace(/[_\-.+]+/g, " ")
    .replace(/\b(final|edit|v\d+|copy|reel|video|img|vid|dsc|mov|mp4|\d{3,})\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export const COLLECTION_COLORS = ["slate", "indigo", "emerald", "amber", "rose", "sky", "violet"] as const;
export type CollectionColor = (typeof COLLECTION_COLORS)[number];

export function isCollectionColor(value: unknown): value is CollectionColor {
  return typeof value === "string" && (COLLECTION_COLORS as readonly string[]).includes(value);
}
