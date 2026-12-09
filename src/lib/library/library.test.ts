import { describe, expect, it } from "vitest";
import { dayKey, monthGrid, shiftMonth, timeKey, zonedToUtc } from "@/lib/calendar/month";
import { engagementRate, fbMetrics, igMetrics, parseInsightValues } from "@/lib/meta/insights";
import { fileNameHint, normaliseTags } from "@/lib/library/tags";

describe("tags", () => {
  it("normalises, dedupes and limits", () => {
    expect(normaliseTags("Summer Sale, #red  shoes,summer sale, ,🔥")).toEqual(["summer-sale", "red-shoes"]);
    expect(normaliseTags(Array.from({ length: 30 }, (_, i) => `t${i}`))).toHaveLength(20);
  });
  it("turns file names into search hints", () => {
    expect(fileNameHint("red-sneakers_v2 FINAL.mp4")).toBe("red sneakers");
    expect(fileNameHint("IMG_20261204_1234.jpg")).toBe("");
  });
});

describe("calendar", () => {
  it("converts wall-clock time in a timezone to UTC and back", () => {
    const d = zonedToUtc("2026-12-05", "19:30", "Asia/Kolkata")!;
    expect(d.toISOString()).toBe("2026-12-05T14:00:00.000Z");
    expect(dayKey(d, "Asia/Kolkata")).toBe("2026-12-05");
    expect(timeKey(d, "Asia/Kolkata")).toBe("19:30");
  });
  it("handles DST and the day boundary", () => {
    expect(zonedToUtc("2026-07-01", "00:15", "Europe/London")!.toISOString()).toBe("2026-06-30T23:15:00.000Z");
    expect(zonedToUtc("2026-02-31", "10:00", "UTC")).toBeNull();
    expect(zonedToUtc("2026-12-05", "25:00", "UTC")).toBeNull();
  });
  it("builds a Monday-first 6-week grid", () => {
    const { days, first, last } = monthGrid("2026-12");
    expect(days).toHaveLength(6);
    expect(first).toBe("2026-11-30"); // Monday
    expect(days[0]).toContain("2026-12-01");
    expect(last).toBe("2027-01-10");
  });
  it("shifts months across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("insights", () => {
  it("parses Instagram insights (total_value and values)", () => {
    const parsed = parseInsightValues({
      data: [
        { name: "views", total_value: { value: 1200 } },
        { name: "reach", values: [{ value: 900 }] },
        { name: "saved", values: [{ value: 7 }] },
      ],
    });
    const m = igMetrics(parsed, { like_count: 50, comments_count: 3 });
    expect(m).toEqual({ views: 1200, reach: 900, likes: 50, comments: 3, shares: null, saves: 7 });
    expect(engagementRate(m)).toBeCloseTo(60 / 1200);
  });
  it("keeps missing numbers null, never 0", () => {
    const m = fbMetrics(parseInsightValues({ data: [{ name: "blue_reels_play_count", values: [{ value: 40 }] }] }), {
      likes: { summary: { total_count: 4 } },
    });
    expect(m).toEqual({ views: 40, reach: null, likes: 4, comments: null, shares: null, saves: null });
    expect(engagementRate({ views: null, reach: null, likes: 1, comments: null, shares: null, saves: null })).toBeNull();
  });
});
