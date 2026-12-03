import "server-only";
import { createHmac } from "node:crypto";

/**
 * Minimal Meta Graph API client (fetch only — no SDK). Every call carries an
 * appsecret_proof, so a leaked token alone can't be replayed from elsewhere
 * when "Require App Secret" is enabled on the app.
 */
const GRAPH = "https://graph.facebook.com";

type GraphErrorBody = {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    is_transient?: boolean;
    error_user_msg?: string;
  };
};

export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: number | null,
    readonly subcode: number | null,
    readonly transient: boolean,
  ) {
    super(message);
    this.name = "MetaApiError";
  }

  /** Token expired, revoked or missing permissions: the user must reconnect. */
  get tokenInvalid() {
    return this.code === 190 || this.code === 102 || this.code === 10 || this.code === 200;
  }

  /** Rate limits, transient and server errors are worth retrying with backoff. */
  get retryable() {
    if (this.tokenInvalid) return false;
    const throttled = [4, 17, 32, 613, 9].includes(this.code ?? -1) || (this.code ?? 0) >= 80000;
    return this.transient || throttled || this.status >= 500 || this.code === 1 || this.code === 2;
  }
}

type FetchLike = typeof fetch;
type Params = Record<string, string | number | boolean | undefined>;

export class GraphClient {
  constructor(
    private readonly accessToken: string,
    readonly version: string,
    private readonly appSecret: string,
    private readonly signal?: AbortSignal,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private auth(): Record<string, string> {
    return {
      access_token: this.accessToken,
      appsecret_proof: createHmac("sha256", this.appSecret).update(this.accessToken).digest("hex"),
    };
  }

  private static clean(params: Params): Record<string, string> {
    return Object.fromEntries(
      Object.entries(params)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
  }

  private async handle<T>(res: Response): Promise<T> {
    const json = (await res.json().catch(() => ({}))) as T & GraphErrorBody;
    if (!res.ok || json.error) {
      const e = json.error ?? {};
      throw new MetaApiError(
        e.error_user_msg ?? e.message ?? `Graph API HTTP ${res.status}`,
        res.status,
        e.code ?? null,
        e.error_subcode ?? null,
        e.is_transient === true,
      );
    }
    return json;
  }

  async get<T>(path: string, params: Params = {}): Promise<T> {
    const query = new URLSearchParams({ ...GraphClient.clean(params), ...this.auth() });
    const res = await this.fetchImpl(`${GRAPH}/${this.version}${path}?${query}`, {
      signal: this.signal,
      cache: "no-store",
    });
    return this.handle<T>(res);
  }

  async post<T>(path: string, params: Params = {}): Promise<T> {
    const res = await this.fetchImpl(`${GRAPH}/${this.version}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...GraphClient.clean(params), ...this.auth() }),
      signal: this.signal,
      cache: "no-store",
    });
    return this.handle<T>(res);
  }

  /**
   * Hosted-file upload for Facebook Reels: Meta fetches the file from fileUrl
   * (Reels Publishing API, step 2 — `file_url` header instead of bytes).
   */
  async uploadHostedFile(uploadUrl: string, fileUrl: string): Promise<{ success: boolean }> {
    const res = await this.fetchImpl(uploadUrl, {
      method: "POST",
      headers: { Authorization: `OAuth ${this.accessToken}`, file_url: fileUrl },
      signal: this.signal,
      cache: "no-store",
    });
    return this.handle(res);
  }
}

/** Calls made with only the app's own credentials (OAuth code exchange). */
export async function graphAppGet<T>(
  version: string,
  path: string,
  params: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<T> {
  const res = await fetchImpl(`${GRAPH}/${version}${path}?${new URLSearchParams(params)}`, {
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as T & GraphErrorBody;
  if (!res.ok || json.error) {
    const e = json.error ?? {};
    throw new MetaApiError(e.message ?? `Graph API HTTP ${res.status}`, res.status, e.code ?? null, e.error_subcode ?? null, false);
  }
  return json;
}
