import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { MetaConfig } from "@/lib/env";
import { GraphClient, MetaApiError } from "@/lib/meta/graph";
import { buildMetaAuthUrl, META_SCOPES } from "@/lib/meta/oauth";
import { fbPublishReel, igCreateContainer, interpretFbReelStatus } from "@/lib/meta/publish";
import { mediaFileName, signMediaToken, verifyMediaToken } from "@/lib/media/signed-url";

type Call = { url: URL; init: RequestInit };
function fakeFetch(respond: (url: URL, init: RequestInit) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const { status = 200, body } = respond(url, init);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}
const form = (init: RequestInit) => new URLSearchParams(String(init.body));

const config: MetaConfig = {
  appId: "123",
  appSecret: "shh",
  version: "v27.0",
  configId: null,
  redirectUri: "https://app.example/api/integrations/meta/callback",
};

describe("Meta login URL", () => {
  it("uses scopes by default and a Login configuration when set", () => {
    const withScopes = new URL(buildMetaAuthUrl(config, "st"));
    expect(withScopes.origin + withScopes.pathname).toBe("https://www.facebook.com/v27.0/dialog/oauth");
    expect(withScopes.searchParams.get("scope")).toBe(META_SCOPES.join(","));
    expect(withScopes.searchParams.get("state")).toBe("st");
    const withConfig = new URL(buildMetaAuthUrl({ ...config, configId: "cfg9" }, "st"));
    expect(withConfig.searchParams.get("config_id")).toBe("cfg9");
    expect(withConfig.searchParams.has("scope")).toBe(false);
  });
});

describe("GraphClient", () => {
  it("signs every call with appsecret_proof and maps errors", async () => {
    const { impl, calls } = fakeFetch(() => ({
      status: 400,
      body: { error: { message: "Invalid OAuth access token", code: 190, error_subcode: 463 } },
    }));
    const graph = new GraphClient("tok", "v27.0", "shh", undefined, impl);
    const err = (await graph.get("/me").catch((e: unknown) => e)) as MetaApiError;
    expect(err).toBeInstanceOf(MetaApiError);
    expect(err.tokenInvalid).toBe(true);
    expect(err.retryable).toBe(false);
    expect(calls[0]?.url.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "shh").update("tok").digest("hex"));
  });

  it("treats throttling and transient errors as retryable", () => {
    expect(new MetaApiError("x", 400, 4, null, false).retryable).toBe(true);
    expect(new MetaApiError("x", 500, 2, null, false).retryable).toBe(true);
    expect(new MetaApiError("x", 400, 100, null, false).retryable).toBe(false);
  });
});

describe("Instagram container", () => {
  it("creates a Reels container for videos and an image container for photos", async () => {
    const { impl, calls } = fakeFetch(() => ({ body: { id: "c1" } }));
    const graph = new GraphClient("tok", "v27.0", "shh", undefined, impl);
    await igCreateContainer(graph, "ig1", { kind: "video", url: "https://x/v.mp4", caption: "hi" });
    await igCreateContainer(graph, "ig1", { kind: "image", url: "https://x/p.jpg", caption: "hi" });
    expect(calls[0]?.url.pathname).toBe("/v27.0/ig1/media");
    expect(Object.fromEntries(form(calls[0]!.init))).toMatchObject({ media_type: "REELS", video_url: "https://x/v.mp4", share_to_feed: "true" });
    expect(Object.fromEntries(form(calls[1]!.init))).toMatchObject({ image_url: "https://x/p.jpg", caption: "hi" });
    expect(form(calls[1]!.init).has("media_type")).toBe(false);
  });
});

describe("Facebook Reels", () => {
  it("start → hosted upload with file_url → finish", async () => {
    const { impl, calls } = fakeFetch((url, init) => {
      if (url.hostname === "rupload.facebook.com") return { body: { success: true } };
      return form(init).get("upload_phase") === "start"
        ? { body: { video_id: "v1", upload_url: "https://rupload.facebook.com/video-upload/v27.0/v1" } }
        : { body: { success: true } };
    });
    const graph = new GraphClient("pagetok", "v27.0", "shh", undefined, impl);
    const id = await fbPublishReel(graph, "page1", { url: "https://app/media/t/a.mp4", description: "d" });
    expect(id).toBe("v1");
    expect(calls).toHaveLength(3);
    const upload = calls[1]!;
    expect(upload.url.hostname).toBe("rupload.facebook.com");
    expect((upload.init.headers as Record<string, string>).file_url).toBe("https://app/media/t/a.mp4");
    expect((upload.init.headers as Record<string, string>).Authorization).toBe("OAuth pagetok");
    expect(Object.fromEntries(form(calls[2]!.init))).toMatchObject({
      video_id: "v1",
      upload_phase: "finish",
      video_state: "PUBLISHED",
      description: "d",
    });
  });

  it("reads Meta's phase report", () => {
    expect(interpretFbReelStatus(undefined)).toEqual({ state: "processing" });
    expect(
      interpretFbReelStatus({ video_status: "ready", publishing_phase: { status: "complete", publish_status: "published" } }),
    ).toEqual({ state: "published" });
    expect(
      interpretFbReelStatus({ processing_phase: { status: "error", errors: [{ message: "Bad aspect ratio" }] } }),
    ).toEqual({ state: "error", reason: "Bad aspect ratio" });
    expect(interpretFbReelStatus({ video_status: "processing", publishing_phase: { status: "in_progress" } }).state).toBe("processing");
  });
});

describe("signed media links", () => {
  const secret = "a".repeat(64);
  it("round-trips and names one file", () => {
    const token = signMediaToken("driveFile_123", secret);
    expect(verifyMediaToken(token, secret)).toEqual({ driveFileId: "driveFile_123" });
  });
  it("rejects tampering, other keys and expiry", () => {
    const token = signMediaToken("f1", secret, { ttlSeconds: 60, now: 1_000_000 });
    const [payload, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ v: "m1", f: "other", e: 9e9 })).toString("base64url");
    expect(verifyMediaToken(`${forged}.${sig}`, secret, 1_000_000)).toBeNull();
    expect(verifyMediaToken(`${payload}.${sig}`, "b".repeat(64), 1_000_000)).toBeNull();
    expect(verifyMediaToken(token, secret, 1_000_000 + 61_000)).toBeNull();
    expect(verifyMediaToken("garbage", secret)).toBeNull();
  });
  it("carries a signed Instagram-photo variant that can't be added by hand", () => {
    const token = signMediaToken("f1", secret, { variant: "ig-photo" });
    expect(verifyMediaToken(token, secret)).toEqual({ driveFileId: "f1", variant: "ig-photo" });
    const [, sig] = signMediaToken("f1", secret).split(".");
    const added = Buffer.from(JSON.stringify({ v: "m1", f: "f1", e: 9e9, x: "ig-photo" })).toString("base64url");
    expect(verifyMediaToken(`${added}.${sig}`, secret)).toBeNull();
  });
  it("gives the URL a safe file name with the right extension", () => {
    expect(mediaFileName("My Video (final).MOV", "video/quicktime")).toBe("My-Video-final-.mov");
    expect(mediaFileName("photo.jpeg", "image/jpeg")).toBe("photo.jpg");
  });
});
