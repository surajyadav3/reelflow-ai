import { describe, expect, it } from "vitest";
import type { ReelValidation } from "@/lib/drive/types";
import { normaliseHashtags, renderCaption, titleFromFileName } from "@/lib/publishing/caption";
import { deriveReelStatus, nextSlot, planTargets, type AccountTarget } from "@/lib/publishing/plan";

const ok = { ok: true, errors: [], warnings: [] };
const bad = (msg: string) => ({ ok: false, errors: [msg], warnings: [] });
const validation = (o: Partial<ReelValidation> = {}): ReelValidation => ({
  status: "ok",
  checked_at: "2026-12-02T00:00:00Z",
  instagram: ok,
  facebook: ok,
  ...o,
});
const ig: AccountTarget = { id: "ig1", platform: "instagram", publishingEnabled: true, connected: true };
const fb: AccountTarget = { id: "fb1", platform: "facebook", publishingEnabled: true, connected: true };

describe("captions", () => {
  it("turns file names into words", () => {
    expect(titleFromFileName("summer-sale_red  sneakers.MP4")).toBe("summer sale red sneakers");
  });

  it("normalises hashtags: adds #, dedupes case-insensitively, drops junk", () => {
    expect(normaliseHashtags("reels, #Reels ##new-arrivals  #ok!")).toEqual(["#reels", "#newarrivals", "#ok"]);
  });

  it("renders the template with hashtags on a new paragraph", () => {
    expect(renderCaption("New: {title} ✨", { fileName: "red-shoes.mp4" }, ["#shoes", "sale"])).toBe(
      "New: red shoes ✨\n\n#shoes #sale",
    );
  });

  it("keeps within Instagram's 30 hashtags, counting the template's own", () => {
    const template = Array.from({ length: 28 }, (_, i) => `#t${i}`).join(" ");
    const caption = renderCaption(template, { fileName: "a.mp4" }, ["#x1", "#x2", "#x3", "#x4"]);
    expect(caption.match(/#\w+/g)).toHaveLength(30);
  });

  it("caps captions at 2,200 characters", () => {
    expect(renderCaption("x".repeat(3000), { fileName: "a.mp4" })).toHaveLength(2200);
  });
});

describe("planTargets", () => {
  it("waits while Drive is still processing", () => {
    expect(planTargets(validation({ status: "pending" }), [ig, fb], ["instagram", "facebook"]).kind).toBe("wait");
    expect(planTargets(null, [ig], ["instagram"]).kind).toBe("wait");
  });

  it("targets every enabled, connected account on the chosen platforms", () => {
    const plan = planTargets(validation(), [ig, fb, { ...fb, id: "fb2", publishingEnabled: false }], ["instagram", "facebook"]);
    expect(plan).toEqual({
      kind: "publish",
      targets: [
        { accountId: "ig1", platform: "instagram" },
        { accountId: "fb1", platform: "facebook" },
      ],
      skipped: [],
    });
  });

  it("skips a platform the file isn't eligible for, and says why", () => {
    const plan = planTargets(validation({ status: "issues", instagram: bad("JPEG only") }), [ig, fb], ["instagram", "facebook"]);
    expect(plan.kind).toBe("publish");
    if (plan.kind === "publish") {
      expect(plan.targets.map((t) => t.platform)).toEqual(["facebook"]);
      expect(plan.skipped).toEqual(["Instagram: JPEG only"]);
    }
  });

  it("respects the default platforms setting", () => {
    const plan = planTargets(validation(), [ig, fb], ["facebook"]);
    expect(plan.kind === "publish" && plan.targets.map((t) => t.accountId)).toEqual(["fb1"]);
  });

  it("returns none when nothing is eligible or connected", () => {
    expect(planTargets(validation({ status: "issues", instagram: bad("too long") }), [ig], ["instagram"])).toEqual({
      kind: "none",
      reason: "Instagram: too long",
    });
  });

  it("waits (never gives up) while no account is ready on the chosen platforms", () => {
    expect(planTargets(validation(), [{ ...ig, connected: false }], ["instagram"]).kind).toBe("wait");
    expect(planTargets(validation(), [{ ...ig, publishingEnabled: false }], ["instagram"]).kind).toBe("wait");
    // Only the Facebook Page connected while posting is Instagram-only.
    expect(planTargets(validation(), [fb], ["instagram"]).kind).toBe("wait");
    expect(planTargets(validation(), [], ["instagram"]).kind).toBe("wait");
  });
});

describe("deriveReelStatus", () => {
  const p = (platform: "instagram" | "facebook", status: Parameters<typeof deriveReelStatus>[0][0]["status"], lastError: string | null = null) => ({
    platform,
    status,
    lastError,
  });

  it("in-flight beats everything; drafts mean awaiting approval", () => {
    expect(deriveReelStatus([p("instagram", "publishing"), p("facebook", "draft")]).status).toBe("publishing");
    expect(deriveReelStatus([p("instagram", "draft"), p("facebook", "published")]).status).toBe("awaiting_approval");
    expect(deriveReelStatus([p("instagram", "scheduled"), p("facebook", "published")]).status).toBe("scheduled");
  });

  it("partly published keeps the failure as detail", () => {
    expect(deriveReelStatus([p("instagram", "failed", "quota"), p("facebook", "published")])).toEqual({
      status: "published",
      detail: "Instagram failed: quota",
    });
    expect(deriveReelStatus([p("instagram", "failed", "x")]).status).toBe("failed");
  });

  it("ignores cancelled publications", () => {
    expect(deriveReelStatus([p("instagram", "cancelled")]).status).toBeNull();
  });
});

describe("nextSlot", () => {
  const now = new Date("2026-12-02T10:00:00Z");
  it("posts now when nothing is scheduled or the gap has passed", () => {
    expect(nextSlot(null, 30, now)).toEqual(now);
    expect(nextSlot(new Date("2026-12-02T09:00:00Z"), 30, now)).toEqual(now);
  });
  it("spaces after the last slot", () => {
    expect(nextSlot(new Date("2026-12-02T09:50:00Z"), 30, now).toISOString()).toBe("2026-12-02T10:20:00.000Z");
    expect(nextSlot(new Date("2026-12-02T11:00:00Z"), 30, now).toISOString()).toBe("2026-12-02T11:30:00.000Z");
  });
});
