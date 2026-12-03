/**
 * Caption from the Settings template until AI captions arrive (Phase 6).
 * Placeholders: {title} — the file name as words ("summer-sale_shoes.mp4" → "summer sale shoes").
 * Instagram limits (content publishing guide): 2200 characters, 30 hashtags.
 */
export const INSTAGRAM_CAPTION_MAX = 2200;
export const INSTAGRAM_HASHTAG_MAX = 30;

export function titleFromFileName(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normaliseHashtags(input: string[] | string): string[] {
  const raw = Array.isArray(input) ? input : input.split(/[\s,]+/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of raw) {
    const clean = tag.trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(`#${clean}`);
  }
  return out;
}

const countHashtags = (text: string) => (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;

export function renderCaption(
  template: string,
  { fileName }: { fileName: string },
  hashtags: string[] = [],
): string {
  const body = template.replaceAll("{title}", titleFromFileName(fileName)).trim();
  // Respect Instagram's 30-hashtag limit, counting tags already in the template.
  const room = Math.max(0, INSTAGRAM_HASHTAG_MAX - countHashtags(body));
  const tags = normaliseHashtags(hashtags).slice(0, room).join(" ");
  const caption = tags ? `${body}\n\n${tags}` : body;
  return caption.length > INSTAGRAM_CAPTION_MAX ? caption.slice(0, INSTAGRAM_CAPTION_MAX).trimEnd() : caption;
}
