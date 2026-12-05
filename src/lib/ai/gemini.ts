import "server-only";

/**
 * Minimal Gemini API client (fetch only). Docs checked 2026-12-03:
 *  - generateContent: POST /v1beta/models/{model}:generateContent, header x-goog-api-key
 *  - Files API (free, auto-deleted after 48 h): resumable upload to /upload/v1beta/files,
 *    then poll GET /v1beta/{name} until state ACTIVE
 *  - JSON output: generationConfig.responseMimeType + responseJsonSchema
 */
const API = "https://generativelanguage.googleapis.com";

type FetchLike = typeof fetch;

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GeminiError";
  }
  /** Busy, rate limited or a server hiccup: try again later / another model. */
  get retryable() {
    return this.status === 429 || this.status >= 500;
  }
}

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } }
  | { fileData: { mimeType: string; fileUri: string } };

export type GeminiFile = { name: string; uri: string; mimeType: string; state: string };

async function failure(res: Response): Promise<GeminiError> {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return new GeminiError(body?.error?.message ?? `Gemini HTTP ${res.status}`, res.status);
}

export class GeminiClient {
  constructor(
    private readonly apiKey: string,
    private readonly signal?: AbortSignal,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private headers(extra: Record<string, string> = {}) {
    return { "x-goog-api-key": this.apiKey, ...extra };
  }

  /** Stream bytes into the Files API without buffering them. */
  async uploadFile(
    body: ReadableStream<Uint8Array> | Uint8Array,
    { sizeBytes, mimeType, displayName }: { sizeBytes: number; mimeType: string; displayName: string },
  ): Promise<GeminiFile> {
    const start = await this.fetchImpl(`${API}/upload/v1beta/files`, {
      method: "POST",
      headers: this.headers({
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(sizeBytes),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ file: { display_name: displayName.slice(0, 120) } }),
      signal: this.signal,
    });
    if (!start.ok) throw await failure(start);
    const uploadUrl = start.headers.get("x-goog-upload-url");
    if (!uploadUrl) throw new GeminiError("Gemini didn't return an upload URL", 502);

    const upload = await this.fetchImpl(uploadUrl, {
      method: "POST",
      headers: {
        "Content-Length": String(sizeBytes),
        "X-Goog-Upload-Offset": "0",
        "X-Goog-Upload-Command": "upload, finalize",
      },
      body: body as BodyInit,
      signal: this.signal,
      // Required by Node's fetch to send a stream body.
      duplex: "half",
    } as RequestInit);
    if (!upload.ok) throw await failure(upload);
    const json = (await upload.json()) as { file?: GeminiFile };
    if (!json.file?.name) throw new GeminiError("Gemini upload returned no file", 502);
    return json.file;
  }

  async getFile(name: string): Promise<GeminiFile> {
    const res = await this.fetchImpl(`${API}/v1beta/${name}`, { headers: this.headers(), signal: this.signal });
    if (!res.ok) throw await failure(res);
    return (await res.json()) as GeminiFile;
  }

  /** Poll until the uploaded video is processed (ACTIVE). */
  async waitUntilActive(name: string, deadline: number, pollMs = 2_000): Promise<GeminiFile> {
    for (;;) {
      const file = await this.getFile(name);
      if (file.state === "ACTIVE") return file;
      if (file.state === "FAILED") throw new GeminiError("Gemini couldn't process the video", 422);
      if (Date.now() + pollMs > deadline) throw new GeminiError("Gemini is still processing the video", 503);
      await new Promise((r) => setTimeout(r, pollMs));
    }
  }

  async deleteFile(name: string): Promise<void> {
    await this.fetchImpl(`${API}/v1beta/${name}`, { method: "DELETE", headers: this.headers() }).catch(() => undefined);
  }

  /** One structured (JSON) answer. */
  async generateJson(
    model: string,
    { system, parts, schema, temperature = 0.8 }: { system: string; parts: GeminiPart[]; schema: object; temperature?: number },
  ): Promise<unknown> {
    const res = await this.fetchImpl(`${API}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
        },
      }),
      signal: this.signal,
    });
    if (!res.ok) throw await failure(res);
    const json = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
    };
    if (json.promptFeedback?.blockReason) {
      throw new GeminiError(`Gemini declined this file (${json.promptFeedback.blockReason})`, 422);
    }
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) {
      throw new GeminiError(`Gemini returned no caption (${json.candidates?.[0]?.finishReason ?? "empty"})`, 422);
    }
    try {
      return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch {
      throw new GeminiError("Gemini's answer wasn't valid JSON", 502);
    }
  }
}
