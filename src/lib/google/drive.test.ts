import { describe, expect, it } from "vitest";
import { DriveApiError, DriveClient } from "@/lib/google/drive";

type Route = (url: URL) => { status?: number; body: unknown };

function fakeFetch(route: Route) {
  const calls: URL[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token");
    const { status = 200, body } = route(url);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  return { impl, calls };
}

describe("DriveClient", () => {
  it("follows changes pages until a new start token", async () => {
    const { impl, calls } = fakeFetch((url) => {
      const token = url.searchParams.get("pageToken");
      if (token === "1") return { body: { changes: [{ fileId: "a", removed: false }], nextPageToken: "2" } };
      return { body: { changes: [{ fileId: "b", removed: true }], newStartPageToken: "3" } };
    });
    const result = await new DriveClient("token", undefined, impl).listChanges("1");
    expect(result).toEqual({
      changes: [
        { fileId: "a", removed: false },
        { fileId: "b", removed: true },
      ],
      newStartPageToken: "3",
    });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.searchParams.get("includeRemoved")).toBe("true");
  });

  it("lists folder media across pages with a safe query", async () => {
    const { impl, calls } = fakeFetch((url) =>
      url.searchParams.get("pageToken")
        ? { body: { files: [{ id: "v2", name: "b.mp4", mimeType: "video/mp4" }] } }
        : { body: { files: [{ id: "v1", name: "a.mp4", mimeType: "video/mp4" }], nextPageToken: "p2" } },
    );
    const files = await new DriveClient("token", undefined, impl).listFolderMedia("fold'er");
    expect(files.map((f) => f.id)).toEqual(["v1", "v2"]);
    expect(calls[0]?.searchParams.get("q")).toBe(
      "'fold\\'er' in parents and trashed = false and (mimeType contains 'video/' or mimeType contains 'image/')",
    );
  });

  it("maps errors and knows which are retryable", async () => {
    const respond = (status: number, reason: string) =>
      new DriveClient(
        "token",
        undefined,
        fakeFetch(() => ({ status, body: { error: { message: "nope", errors: [{ reason }] } } })).impl,
      ).getFile("abcdefghijkl");

    const notFound = await respond(404, "notFound").catch((e) => e);
    expect(notFound).toBeInstanceOf(DriveApiError);
    expect(notFound.retryable).toBe(false);

    expect((await respond(403, "userRateLimitExceeded").catch((e) => e)).retryable).toBe(true);
    expect((await respond(503, "backendError").catch((e) => e)).retryable).toBe(true);
  });
});
