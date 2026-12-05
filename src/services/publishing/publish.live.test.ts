/**
 * Publishing against the real database (Supabase from .env.local) with a fake
 * Meta Graph API — nothing is posted anywhere. Run: npm run test:live
 *
 * Covers: planning new files into spaced posts, the Instagram container →
 * poll → publish flow, Facebook Reels start → hosted upload → finish → status,
 * Facebook photos, approval mode, reject, and the Reel status roll-up.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { encryptSecret } from "@/lib/crypto";
import { mediaMetaFromDrive, validateMedia } from "@/lib/drive/validation";
import { verifyMediaToken } from "@/lib/media/signed-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { DeferJob } from "@/services/jobs/errors";
import { runPublication } from "@/services/publishing/publish";
import { planNewReels, publishReelNow, rejectReel } from "@/services/publishing/queue";
import type { Json, Tables } from "@/types/database";

// Record queued jobs instead of writing them: a running job runner (npm run jobs:dev or
// pg_cron) would otherwise pick up the test's posts while the test drives them.
const enqueued = vi.hoisted(() => [] as { type: string; payload: unknown; runAt?: Date; dedupeKey?: string }[]);
vi.mock("@/services/jobs/enqueue", () => ({
  enqueueJob: async (type: string, payload: unknown, options: { runAt?: Date; dedupeKey?: string } = {}) => {
    enqueued.push({ type, payload, ...options });
    return enqueued.length;
  },
}));

const PREFIX = "livetest-";
const supabase = createAdminClient();
const ids = { accounts: [] as string[], reels: [] as string[] };
let skipReason: string | null = null;
let originalSettings: { require_approval: boolean; post_spacing_minutes: number; best_time_posting: boolean } | null = null;

// ── Fake Graph API ──────────────────────────────────────────────────────────
const metaCalls: { method: string; path: string; params: URLSearchParams; headers: Record<string, string> }[] = [];
const containerPolls = new Map<string, number>();
let containerSeq = 0;

function graphResponse(method: string, url: URL, params: URLSearchParams) {
  const path = url.pathname.replace(/^\/v27\.0/, "");
  if (url.hostname === "rupload.facebook.com") return { success: true };
  if (path.endsWith("/content_publishing_limit")) return { data: [{ quota_usage: 1, config: { quota_total: 50 } }] };
  if (method === "POST" && path.endsWith("/media")) return { id: `cont-${++containerSeq}` };
  if (method === "POST" && path.endsWith("/media_publish")) return { id: `igmedia-${params.get("creation_id")}` };
  if (path.startsWith("/cont-")) {
    // Videos report IN_PROGRESS once before FINISHED.
    const n = (containerPolls.get(path) ?? 0) + 1;
    containerPolls.set(path, n);
    return { status_code: n === 1 && path === "/cont-1" ? "IN_PROGRESS" : "FINISHED" };
  }
  if (path.startsWith("/igmedia-")) return { permalink: `https://www.instagram.com/reel/${path.slice(1)}/` };
  if (method === "POST" && path.endsWith("/video_reels")) {
    return params.get("upload_phase") === "start"
      ? { video_id: "fbvid1", upload_url: "https://rupload.facebook.com/video-upload/v27.0/fbvid1" }
      : { success: true };
  }
  if (path === "/fbvid1" && params.get("fields") === "status") {
    return { status: { video_status: "ready", publishing_phase: { status: "complete", publish_status: "published" } } };
  }
  if (path === "/fbvid1") return { permalink_url: "/reel/fbvid1" };
  if (method === "POST" && path.endsWith("/photos")) return { id: "ph1", post_id: "page1_ph1" };
  if (path === "/page1_ph1") return { permalink_url: "https://www.facebook.com/page1/posts/ph1" };
  return { error: { message: `Unexpected call ${method} ${path}`, code: 100 } };
}

const realFetch = globalThis.fetch;
const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://invalid").hostname;
const fakeFetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  // The database is real; Meta is fake; anything else is a test bug.
  if (url.hostname === supabaseHost) return realFetch(input, init);
  if (!/facebook\.com$/.test(url.hostname)) {
    throw new Error(`Live test must not call ${url.hostname}`);
  }
  const method = init.method ?? "GET";
  const params = method === "POST" && init.body ? new URLSearchParams(String(init.body)) : url.searchParams;
  metaCalls.push({ method, path: url.pathname, params, headers: (init.headers ?? {}) as Record<string, string> });
  const body = graphResponse(method, url, params);
  return new Response(JSON.stringify(body), { status: "error" in body ? 400 : 200 });
});

const fakeJob = (): Tables<"jobs"> => ({
  id: 0,
  type: "publish.run",
  payload: {},
  status: "running",
  priority: 0,
  run_at: new Date().toISOString(),
  attempts: 1,
  max_attempts: 5,
  dedupe_key: null,
  locked_at: new Date().toISOString(),
  last_error: null,
  completed_at: null,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

/** Run a publication until it stops deferring (as the job runner would over several ticks). */
async function drive(publicationId: string, maxSteps = 5) {
  const notes: string[] = [];
  for (let i = 0; i < maxSteps; i++) {
    try {
      await runPublication(publicationId, { supabase, job: fakeJob(), signal: new AbortController().signal });
      return notes;
    } catch (err) {
      if (!(err instanceof DeferJob)) throw err;
      notes.push(err.message);
    }
  }
  throw new Error(`Still deferring after ${maxSteps} steps: ${notes.join(" | ")}`);
}

async function addReel(n: number, kind: "video" | "image") {
  const file = {
    id: `${PREFIX}pub000${n}`,
    name: `${PREFIX}${kind}-${n}.${kind === "video" ? "mp4" : "jpg"}`,
    mimeType: kind === "video" ? "video/mp4" : "image/jpeg",
    size: kind === "video" ? "40000000" : "2000000",
    ...(kind === "video"
      ? { videoMediaMetadata: { width: 1080, height: 1920, durationMillis: "30000" } }
      : { imageMediaMetadata: { width: 1080, height: 1350 } }),
  };
  const meta = mediaMetaFromDrive(file);
  const { data, error } = await supabase
    .from("reels")
    .insert({
      drive_file_id: file.id,
      file_name: file.name,
      mime_type: file.mimeType,
      media_kind: kind,
      size_bytes: meta.sizeBytes,
      duration_ms: meta.durationMs,
      width: meta.width,
      height: meta.height,
      validation: validateMedia(meta) as unknown as Json,
    })
    .select("id")
    .single();
  if (error) throw error;
  ids.reels.push(data.id);
  return data.id;
}

/** [facebook, instagram] — sorted by name (the enum's own order is instagram first). */
const pubsFor = async (reelId: string) =>
  ((await supabase.from("publications").select("*").eq("reel_id", reelId)).data ?? []).sort((x, y) =>
    x.platform.localeCompare(y.platform),
  );

beforeAll(async () => {
  // Never plan posts for real accounts or real files.
  const [{ count: realAccounts }, { count: realNew }] = await Promise.all([
    supabase.from("social_accounts").select("id", { count: "exact", head: true }).not("account_id", "like", `${PREFIX}%`),
    supabase
      .from("reels")
      .select("id", { count: "exact", head: true })
      .eq("status", "uploaded")
      .not("drive_file_id", "like", `${PREFIX}%`),
  ]);
  if ((realAccounts ?? 0) > 0 || (realNew ?? 0) > 0) {
    skipReason = "real Meta accounts or unposted files exist";
    return;
  }

  process.env.META_APP_ID = "livetest-app";
  process.env.META_APP_SECRET = "livetest-secret";
  process.env.NEXT_PUBLIC_APP_URL = "https://reelflow.test";
  process.env.GEMINI_API_KEY = ""; // template captions unless a test turns AI on
  vi.stubGlobal("fetch", fakeFetch);

  const { data: settings } = await supabase.from("app_settings").select("require_approval, post_spacing_minutes, best_time_posting").single();
  originalSettings = settings;
  await supabase.from("app_settings").update({ require_approval: false, post_spacing_minutes: 30, best_time_posting: false }).eq("id", true);

  const token = encryptSecret("livetest-page-token");
  const { data, error } = await supabase
    .from("social_accounts")
    .insert([
      { platform: "facebook", account_id: `${PREFIX}page1`, account_name: "Livetest Page", encrypted_access_token: token, publishing_enabled: true },
      {
        platform: "instagram",
        account_id: `${PREFIX}ig1`,
        account_name: "Livetest IG",
        username: "livetest",
        linked_page_id: `${PREFIX}page1`,
        encrypted_access_token: token,
        publishing_enabled: true,
      },
    ])
    .select("id");
  if (error) throw error;
  ids.accounts.push(...data.map((a) => a.id));
});

afterAll(async () => {
  vi.unstubAllGlobals();
  if (skipReason) return;
  const { data: pubs } = await supabase.from("publications").select("id").in("reel_id", ids.reels);
  const pubIds = (pubs ?? []).map((p) => p.id);
  await supabase.from("jobs").delete().in("dedupe_key", pubIds.map((id) => `publish:${id}`));
  await supabase.from("activity_log").delete().in("reel_id", ids.reels);
  await supabase.from("activity_log").delete().like("message", "%item%scheduled to post%").gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  await supabase.from("activity_log").delete().like("message", "%waiting for approval%").gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString());
  await supabase.from("publications").delete().in("reel_id", ids.reels);
  await supabase.from("generated_content").delete().in("reel_id", ids.reels);
  await supabase.from("reels").delete().in("id", ids.reels);
  await supabase.from("social_accounts").delete().in("id", ids.accounts);
  if (originalSettings) await supabase.from("app_settings").update(originalSettings).eq("id", true);
});

describe("publishing (live DB, fake Meta)", () => {
  it("plans new files into spaced posts on both platforms", async ({ skip }) => {
    if (skipReason) skip(skipReason);
    const video = await addReel(1, "video");
    const photo = await addReel(2, "image");

    expect((await planNewReels(supabase)).planned).toBe(2);
    expect((await planNewReels(supabase)).planned).toBe(0); // idempotent

    const [vPubs, pPubs] = [await pubsFor(video), await pubsFor(photo)];
    expect(vPubs.map((p) => [p.platform, p.status])).toEqual([["facebook", "scheduled"], ["instagram", "scheduled"]]);
    expect(pPubs).toHaveLength(2);
    expect(vPubs[0]?.caption).toBe(`${PREFIX}video 1`.replace("-", " "));
    // The photo goes out 30 minutes after the video.
    const gap = new Date(pPubs[0]!.scheduled_at!).getTime() - new Date(vPubs[0]!.scheduled_at!).getTime();
    expect(gap).toBe(30 * 60_000);

    expect(enqueued.map((j) => j.dedupeKey).sort()).toEqual([...vPubs, ...pPubs].map((p) => `publish:${p.id}`).sort());
    expect(enqueued.every((j) => j.type === "publish.run")).toBe(true);
    expect((await supabase.from("reels").select("status").eq("id", video).single()).data?.status).toBe("scheduled");
  });

  it("posts a video as an Instagram Reel and a Facebook Reel", async ({ skip }) => {
    if (skipReason) skip(skipReason);
    const video = ids.reels[0]!;
    const [fb, ig] = await pubsFor(video);

    const igNotes = await drive(ig!.id);
    expect(igNotes).toEqual(["Instagram is processing the upload", "Instagram is processing the upload"]);
    const create = metaCalls.find((c) => c.method === "POST" && c.path.endsWith("/media"))!;
    expect(create.params.get("media_type")).toBe("REELS");
    const mediaUrl = new URL(create.params.get("video_url")!);
    expect(mediaUrl.origin).toBe("https://reelflow.test");
    const token = mediaUrl.pathname.split("/")[3]!;
    expect(verifyMediaToken(token, process.env.TOKEN_ENCRYPTION_KEY!)).toEqual({ driveFileId: `${PREFIX}pub0001` });

    await drive(fb!.id);
    const upload = metaCalls.find((c) => c.path.includes("/video-upload/"))!;
    expect(upload.headers.file_url).toMatch(/^https:\/\/reelflow\.test\/api\/media\//);

    const [fbDone, igDone] = await pubsFor(video);
    expect(igDone).toMatchObject({ status: "published", media_id: "igmedia-cont-1", permalink: "https://www.instagram.com/reel/igmedia-cont-1/" });
    expect(fbDone).toMatchObject({ status: "published", media_id: "fbvid1", permalink: "https://www.facebook.com/reel/fbvid1" });
    expect((await supabase.from("reels").select("status").eq("id", video).single()).data?.status).toBe("published");
  });

  it("waits for its slot, then posts a photo to both platforms on 'Post now'", async ({ skip }) => {
    if (skipReason) skip(skipReason);
    const photo = ids.reels[1]!;
    const [fb, ig] = await pubsFor(photo);
    await expect(
      runPublication(fb!.id, { supabase, job: fakeJob(), signal: new AbortController().signal }),
    ).rejects.toThrow("Scheduled for later");

    expect(await publishReelNow(supabase, photo)).toBe(2);
    await drive(ig!.id);
    await drive(fb!.id);
    const create = metaCalls.filter((c) => c.method === "POST" && c.path.endsWith("/media")).at(-1)!;
    expect(create.params.get("image_url")).toMatch(/\.jpg$/);
    const [fbDone, igDone] = await pubsFor(photo);
    expect(igDone?.status).toBe("published");
    expect(fbDone).toMatchObject({ status: "published", media_id: "page1_ph1" });
  });

  it("with AI on, captions come first and each platform gets its own", async ({ skip }) => {
    if (skipReason) skip(skipReason);
    process.env.GEMINI_API_KEY = "livetest-fake-key";
    try {
      await supabase.from("app_settings").update({ require_approval: true }).eq("id", true);
      const reel = await addReel(4, "video");
      enqueued.length = 0;
      await planNewReels(supabase);
      // Not planned yet: a caption job is queued instead.
      expect(await pubsFor(reel)).toHaveLength(0);
      expect(enqueued).toEqual([expect.objectContaining({ type: "content.generate", payload: { reelId: reel }, dedupeKey: `content:${reel}` })]);

      // What the caption job saves:
      await supabase.from("generated_content").insert({
        reel_id: reel,
        version: 1,
        instagram_caption: "IG hook\n\n#a #b",
        facebook_caption: "FB hook\n\n#a",
        hook: "IG hook",
        hashtags: ["#a", "#b"],
        cover_offset_ms: 2500,
        is_selected: true,
      });
      await supabase.from("reels").update({ status: "content_generated" }).eq("id", reel);
      await planNewReels(supabase);
      const [fb, ig] = await pubsFor(reel);
      expect(ig).toMatchObject({ status: "draft", caption: "IG hook\n\n#a #b" });
      expect(fb).toMatchObject({ status: "draft", caption: "FB hook\n\n#a" });
      await rejectReel(supabase, reel);
    } finally {
      process.env.GEMINI_API_KEY = "";
    }
  });

  it("approval mode drafts new files; reject cancels them", async ({ skip }) => {
    if (skipReason) skip(skipReason);
    await supabase.from("app_settings").update({ require_approval: true }).eq("id", true);
    const reel = await addReel(3, "video");
    await planNewReels(supabase);
    const pubs = await pubsFor(reel);
    expect(pubs.map((p) => p.status)).toEqual(["draft", "draft"]);
    expect((await supabase.from("reels").select("status").eq("id", reel).single()).data?.status).toBe("awaiting_approval");

    await rejectReel(supabase, reel);
    expect((await pubsFor(reel)).map((p) => p.status)).toEqual(["cancelled", "cancelled"]);
    expect((await supabase.from("reels").select("status").eq("id", reel).single()).data?.status).toBe("rejected");
  });
});
