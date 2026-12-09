import { describe, expect, it } from "vitest";
import { buildCaptionRequest, finaliseCaptions } from "@/lib/ai/caption-prompt";
import { GeminiClient, GeminiError } from "@/lib/ai/gemini";
import {
  combineAudiences,
  defaultPeakHoursUtc,
  describeHours,
  nextBestSlot,
  parseOnlineFollowers,
  peakHours,
  tzOffsetHours,
} from "@/lib/publishing/best-time";

const raw = {
  summary: "A hand unboxes a plush toy.",
  is_product: true,
  hook: "This plush sold out in 2 hours 👀",
  instagram_caption: "This plush sold out in 2 hours 👀\nSoft, huggable #cute\nTap the link in bio to shop",
  facebook_caption: "Look who's back in stock! #plush",
  cta: "Tap the link in bio to shop",
  hashtags: ["plushies", "#AnimeMerch", "kawaii", "plushies", "cozy", "gift", "toys"],
  cover_time_seconds: 3.4,
};

describe("finaliseCaptions", () => {
  it("strips stray hashtags from the body and appends AI + brand tags (≤ 5 AI tags, deduped)", () => {
    const r = finaliseCaptions(raw, { defaultHashtags: ["#oshidori", "#kawaii"], durationMs: 20_000 });
    expect(r.hashtags).toEqual(["#plushies", "#AnimeMerch", "#kawaii", "#cozy", "#gift", "#oshidori"]);
    expect(r.instagramCaption).toBe(
      "This plush sold out in 2 hours 👀\nSoft, huggable\nTap the link in bio to shop\n\n#plushies #AnimeMerch #kawaii #cozy #gift #oshidori",
    );
    expect(r.facebookCaption).toBe("Look who's back in stock!\n\n#plushies #AnimeMerch #kawaii");
    expect(r.coverOffsetMs).toBe(3400);
    expect(r.isProduct).toBe(true);
  });

  it("keeps the cover inside the video and tolerates missing optional fields", () => {
    expect(finaliseCaptions({ ...raw, cover_time_seconds: 99 }, { defaultHashtags: [], durationMs: 10_000 }).coverOffsetMs).toBe(9900);
    const r = finaliseCaptions({ ...raw, cover_time_seconds: null, cta: undefined, hashtags: undefined }, { defaultHashtags: [], durationMs: null });
    expect(r.coverOffsetMs).toBeNull();
    expect(r.hashtags).toEqual([]);
  });

  it("never exceeds Instagram's 2,200 characters, hashtags included", () => {
    const r = finaliseCaptions({ ...raw, instagram_caption: "x".repeat(3000) }, { defaultHashtags: [], durationMs: null });
    expect(r.instagramCaption.length).toBeLessThanOrEqual(2200);
    expect(r.instagramCaption.endsWith("#gift")).toBe(true);
  });

  it("rejects answers without captions", () => {
    expect(() => finaliseCaptions({ hook: "" }, { defaultHashtags: [], durationMs: null })).toThrow();
  });

  it("builds the request with brand notes and the still-frame caveat", () => {
    const text = buildCaptionRequest({ fileName: "a.mp4", kind: "video", durationMs: 31_000, guidelines: " We are Oshi Dori ", source: "thumbnail" });
    expect(text).toContain("31-second vertical video");
    expect(text).toContain("one still frame");
    expect(text).toContain("We are Oshi Dori");
  });
});

describe("best time", () => {
  it("knows timezone offsets", () => {
    expect(tzOffsetHours("Asia/Kolkata", new Date("2026-12-03T00:00:00Z"))).toBe(5.5);
    expect(tzOffsetHours("America/Los_Angeles", new Date("2026-12-03T00:00:00Z"))).toBe(-8);
  });

  it("turns online_followers (Pacific hours) into UTC-hour weights averaged across days", () => {
    const day = (end: string, peakHour: number) => ({
      end_time: end,
      value: Object.fromEntries(Array.from({ length: 24 }, (_, h) => [String(h), h === peakHour ? 100 : 10])),
    });
    const weights = parseOnlineFollowers({
      data: [{ name: "online_followers", values: [day("2026-12-01T08:00:00+0000", 6), day("2026-12-02T08:00:00+0000", 6)] }],
    })!;
    // 06:00 Pacific (UTC-8) = 14:00 UTC
    expect(weights[14]).toBe(100);
    expect(weights[13]).toBe(10);
    expect(parseOnlineFollowers({ data: [] })).toBeNull();
    expect(parseOnlineFollowers({ data: [{ values: [{ value: {} }] }] })).toBeNull();
  });

  it("picks 3–6 peak hours and combines accounts fairly", () => {
    const w = Array.from({ length: 24 }, (_, h) => (h >= 13 && h <= 16 ? 95 + h : 10));
    expect(peakHours(w)).toEqual([13, 14, 15, 16]);
    const flat = Array.from({ length: 24 }, (_, h) => (h === 5 ? 100 : 1));
    expect(peakHours(flat)).toHaveLength(3);
    const big = Array.from({ length: 24 }, (_, h) => (h === 2 ? 10_000 : 100));
    const small = Array.from({ length: 24 }, (_, h) => (h === 20 ? 10 : 1));
    const combined = combineAudiences([big, small, null])!;
    // Each account's own peak counts equally, however big the account.
    expect(combined[2]).toBeGreaterThan(0.5);
    expect(combined[20]).toBeGreaterThan(0.5);
    expect(Math.max(...combined.filter((_, h) => h !== 2 && h !== 20))).toBeLessThan(0.1);
  });

  it("defaults to lunch and evening prime time in the app's timezone", () => {
    // India: 12,13,19,20,21 local → 6,7,13,14,15 UTC (half-hour offset rounds to the containing hour)
    expect(defaultPeakHoursUtc("Asia/Kolkata", new Date("2026-12-03T00:00:00Z"))).toEqual([6, 7, 13, 14, 15]);
  });

  it("moves a slot into the next peak hour", () => {
    const peaks = [13, 14];
    expect(nextBestSlot(new Date("2026-12-03T13:40:00Z"), peaks).toISOString()).toBe("2026-12-03T13:40:00.000Z");
    expect(nextBestSlot(new Date("2026-12-03T15:10:00Z"), peaks).toISOString()).toBe("2026-12-04T13:00:00.000Z");
    expect(nextBestSlot(new Date("2026-12-03T09:00:00Z"), []).toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });

  it("describes hours in local time", () => {
    expect(describeHours([13, 14], "Asia/Kolkata", new Date("2026-12-03T00:00:00Z"))).toBe("6:30 pm, 7:30 pm");
  });
});

describe("GeminiClient", () => {
  const fake = (handler: (url: URL, init: RequestInit) => Response) => {
    const calls: { url: URL; init: RequestInit }[] = [];
    const impl = (async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      return handler(url, init);
    }) as typeof fetch;
    return { impl, calls };
  };

  it("uploads with the resumable protocol and waits for ACTIVE", async () => {
    let polls = 0;
    const { impl, calls } = fake((url) => {
      if (url.pathname === "/upload/v1beta/files") {
        return new Response("{}", { headers: { "x-goog-upload-url": "https://upload.example/session1" } });
      }
      if (url.hostname === "upload.example") {
        return Response.json({ file: { name: "files/abc", uri: "https://g/files/abc", mimeType: "video/mp4", state: "PROCESSING" } });
      }
      polls++;
      return Response.json({ name: "files/abc", uri: "https://g/files/abc", mimeType: "video/mp4", state: polls < 2 ? "PROCESSING" : "ACTIVE" });
    });
    const client = new GeminiClient("key", undefined, impl);
    const file = await client.uploadFile(new Uint8Array([1, 2, 3]), { sizeBytes: 3, mimeType: "video/mp4", displayName: "x" });
    const active = await client.waitUntilActive(file.name, Date.now() + 10_000, 1);
    expect(active.state).toBe("ACTIVE");
    const start = calls[0]!.init.headers as Record<string, string>;
    expect(start["X-Goog-Upload-Protocol"]).toBe("resumable");
    expect(start["X-Goog-Upload-Header-Content-Length"]).toBe("3");
    expect(start["x-goog-api-key"]).toBe("key");
    expect((calls[1]!.init.headers as Record<string, string>)["X-Goog-Upload-Command"]).toBe("upload, finalize");
  });

  it("asks for JSON and parses it; maps errors", async () => {
    const { impl, calls } = fake((url) =>
      url.pathname.includes("busy-model")
        ? Response.json({ error: { message: "Resource exhausted" } }, { status: 429 })
        : Response.json({ candidates: [{ content: { parts: [{ text: '{"hook":"hi"}' }] } }] }),
    );
    const client = new GeminiClient("key", undefined, impl);
    expect(await client.generateJson("gemini-3.8-flash", { system: "s", parts: [{ text: "t" }], schema: {} })).toEqual({ hook: "hi" });
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(calls[0]!.url.pathname).toBe("/v1beta/models/gemini-3.8-flash:generateContent");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.systemInstruction.parts[0].text).toBe("s");
    const err = await client.generateJson("busy-model", { system: "s", parts: [], schema: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GeminiError);
    expect((err as GeminiError).retryable).toBe(true);
  });
});

describe("linked products in captions", () => {
  it("adds the product page to Facebook only, and only for product posts", () => {
    const url = "https://shop.example.com/products/plush";
    const r = finaliseCaptions(raw, { defaultHashtags: [], durationMs: null, productUrl: url });
    expect(r.facebookCaption).toContain(`\n\n🛒 ${url}\n\n#`);
    expect(r.instagramCaption).not.toContain(url);
    const notProduct = finaliseCaptions({ ...raw, is_product: false }, { defaultHashtags: [], durationMs: null, productUrl: url });
    expect(notProduct.facebookCaption).not.toContain(url);
  });
  it("names the product in the request without inviting prices or links", () => {
    const text = buildCaptionRequest({
      fileName: "x.mp4",
      kind: "video",
      durationMs: null,
      guidelines: "",
      source: "full",
      product: { name: "Red Sneakers", store: "My Shop" },
    });
    expect(text).toContain('"Red Sneakers" from My Shop');
    expect(text).toContain("Don't add prices, links");
  });
});
