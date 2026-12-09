import { z } from "zod";
import { INSTAGRAM_CAPTION_MAX, INSTAGRAM_HASHTAG_MAX, normaliseHashtags } from "@/lib/publishing/caption";

/**
 * The caption brief Gemini follows after watching the video (or looking at the
 * photo). Pure — unit tested. The user's choices (2026-12-03): English; the
 * call to action depends on the clip (shop for products, engagement otherwise).
 */

export const CAPTION_SYSTEM = `You are a senior social media copywriter who writes Instagram Reels and Facebook captions that stop the scroll and earn saves, shares and comments.

You will be given one video or photo that is about to be posted. Watch or look at it carefully first. Then write captions in English.

Rules:
- Describe only what is actually in the media (and the brand notes, if given). Never invent prices, discounts, product names, specs, claims, links, dates or offers.
- The file name is only a hint and may be meaningless.
- hook: the first line, at most 110 characters, shown before "more". Make it specific and curiosity-driven (a bold claim you can back up from the media, a question, a relatable moment or a result). No hashtags, no clickbait you can't deliver, at most 1 emoji.
- instagram_caption: start with the hook line, then 1–3 short lines of value or story, then a call to action on its own line. 150–400 characters. Weave in 1–2 words people would search for (Instagram search uses captions). 0–3 emojis. No hashtags (they're added separately).
- facebook_caption: same idea, warmer and conversational, can be slightly longer (max 600 characters), 0–2 emojis, ends with a question or call to action. No hashtags.
- is_product: true when a product being shown/sold is the focus of the media.
- cta: if is_product, a shopping call to action that doesn't invent details ("Tap the link in bio to shop", "Comment SHOP and we'll send the link", "Save this for your next order"); otherwise an engagement call to action (ask a specific question, "Save this for later", "Send this to someone who…", "Follow for more").
- hashtags: 3 to 5 specific hashtags that match what is in the media — a mix of niche/topic tags and one broader tag. No generic spam (#follow4follow, #like4like, #viral, #fyp, #explore), no brand names unless shown or given in the brand notes. Lowercase or camelCase, without spaces.
- summary: one plain sentence describing the media, for the dashboard.
- cover_time_seconds (videos only, else null): the moment with the most eye-catching, sharp, well-lit frame where the main subject is clearly visible — not a blurry transition or black frame.`;

export const CAPTION_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    is_product: { type: "boolean" },
    hook: { type: "string" },
    instagram_caption: { type: "string" },
    facebook_caption: { type: "string" },
    cta: { type: "string" },
    hashtags: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 8 },
    cover_time_seconds: { type: ["number", "null"] },
  },
  required: ["summary", "is_product", "hook", "instagram_caption", "facebook_caption", "cta", "hashtags", "cover_time_seconds"],
} as const;

export function buildCaptionRequest({
  fileName,
  kind,
  durationMs,
  guidelines,
  source,
  product,
}: {
  fileName: string;
  kind: "video" | "image";
  durationMs: number | null;
  guidelines: string;
  /** "full" when the AI sees the media itself; "thumbnail" for a still from a large video. */
  source: "full" | "thumbnail";
  /** Product this file was linked to in ReelFlow (from the store's own catalogue). */
  product?: { name: string; store: string } | null;
}): string {
  const lines = [
    kind === "video"
      ? `This is a ${durationMs ? `${Math.round(durationMs / 1000)}-second ` : ""}vertical video for Instagram Reels and Facebook Reels.`
      : "This is a photo for an Instagram and Facebook feed post.",
    source === "thumbnail" ? "You are only seeing one still frame from the video; write captions that fit it, and set cover_time_seconds to null." : "",
    `File name (hint only): ${fileName}`,
    product
      ? `The product in this media is "${product.name}" from ${product.store}. You may name it exactly like that; treat it as the product focus (is_product = true) unless it clearly isn't shown. Don't add prices, links or claims about it.`
      : "",
    guidelines.trim() ? `Brand notes from the account owner (follow these):\n${guidelines.trim()}` : "",
    "Write the captions now.",
  ];
  return lines.filter(Boolean).join("\n\n");
}

const resultSchema = z.object({
  summary: z.string().trim().max(1000).catch(""),
  is_product: z.boolean().catch(false),
  hook: z.string().trim().min(1),
  instagram_caption: z.string().trim().min(1),
  facebook_caption: z.string().trim().min(1),
  cta: z.string().trim().catch(""),
  hashtags: z.array(z.string()).catch([]),
  cover_time_seconds: z.number().nullable().catch(null),
});

export type CaptionResult = {
  summary: string;
  isProduct: boolean;
  hook: string;
  cta: string;
  /** AI hashtags merged with the account's default tags (deduped, ≤ 30). */
  hashtags: string[];
  /** Final captions as posted (hashtags appended). */
  instagramCaption: string;
  facebookCaption: string;
  coverOffsetMs: number | null;
};

const stripHashtags = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Validate Gemini's JSON and turn it into the captions that get posted. */
export function finaliseCaptions(
  raw: unknown,
  {
    defaultHashtags,
    durationMs,
    productUrl = null,
  }: {
    defaultHashtags: string[];
    durationMs: number | null;
    /** Real product page; links are clickable on Facebook only, so it's added there. */
    productUrl?: string | null;
  },
): CaptionResult {
  const r = resultSchema.parse(raw);
  // AI tags first (most relevant), then the brand's own tags.
  const aiTags = normaliseHashtags(r.hashtags).slice(0, 5);
  const hashtags = normaliseHashtags([...aiTags, ...defaultHashtags]).slice(0, INSTAGRAM_HASHTAG_MAX);

  const withTags = (body: string, tags: string[], max: number) => {
    const tagLine = tags.join(" ");
    const room = max - (tagLine ? tagLine.length + 2 : 0);
    const text = body.length > room ? body.slice(0, Math.max(0, room)).trimEnd() : body;
    return tagLine ? `${text}\n\n${tagLine}` : text;
  };

  let cover: number | null = null;
  if (r.cover_time_seconds !== null && r.cover_time_seconds >= 0) {
    const ms = Math.round(r.cover_time_seconds * 1000);
    cover = durationMs ? Math.min(ms, Math.max(durationMs - 100, 0)) : ms;
  }

  return {
    summary: r.summary,
    isProduct: r.is_product,
    hook: r.hook.slice(0, 200),
    cta: r.cta.slice(0, 200),
    hashtags,
    instagramCaption: withTags(stripHashtags(r.instagram_caption), hashtags, INSTAGRAM_CAPTION_MAX),
    // Facebook: fewer hashtags read better.
    facebookCaption: withTags(
      productUrl && r.is_product
        ? `${stripHashtags(r.facebook_caption)}\n\n🛒 ${productUrl}`
        : stripHashtags(r.facebook_caption),
      hashtags.slice(0, 3),
      5000,
    ),
    coverOffsetMs: cover,
  };
}
