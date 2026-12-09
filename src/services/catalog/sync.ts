import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  catalogPath,
  isPublicHttpsUrl,
  PAGE_SIZE,
  parseCatalogPage,
  robotsAllows,
  type CatalogKind,
  type CatalogProduct,
} from "@/lib/catalog/sources";
import { getAppUrl } from "@/lib/env";
import { logActivity } from "@/services/activity";
import { enqueueJob } from "@/services/jobs/enqueue";
import { PermanentJobError } from "@/services/jobs/errors";
import type { Database, Json } from "@/types/database";

type Db = SupabaseClient<Database>;

/** Identifies ReelFlow to stores (and their robots.txt). */
export const catalogUserAgent = () => `ReelFlowBot/1.0 (+${getAppUrl()})`;

/** Pause between catalogue pages: polite to the store, well inside one tick. */
const PAGE_DELAY_MS = 500;
/** Safety cap: 200 pages ≈ 50,000 Shopify products. */
const MAX_PAGES = 200;

export type CatalogConfig = { currency?: string; detected?: CatalogKind };

export function readCatalogConfig(value: Json): CatalogConfig {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    currency: typeof v.currency === "string" ? v.currency : undefined,
    detected: v.detected === "shopify" || v.detected === "woocommerce" ? v.detected : undefined,
  };
}

/** Failure a store, not ReelFlow, has to fix: shown on the Product Websites page. */
export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CatalogError";
  }
}

async function getJson(url: string, signal?: AbortSignal): Promise<{ status: number; json: unknown }> {
  const res = await fetch(url, {
    headers: { "User-Agent": catalogUserAgent(), Accept: "application/json" },
    redirect: "follow",
    signal,
    cache: "no-store",
  });
  if (!isPublicHttpsUrl(res.url || url)) throw new CatalogError("The store redirected to an address ReelFlow won't read.");
  if (!res.ok) return { status: res.status, json: null };
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("json")) return { status: res.status, json: null };
  return { status: res.status, json: await res.json().catch(() => null) };
}

/** Which public catalogue the store has (Shopify first, then WooCommerce). */
export async function detectCatalog(origin: string, signal?: AbortSignal): Promise<CatalogKind> {
  for (const kind of ["shopify", "woocommerce"] as const) {
    const path = kind === "shopify" ? "/products.json?limit=1" : "/wp-json/wc/store/v1/products?per_page=1";
    const { json } = await getJson(`${origin}${path}`, signal).catch(() => ({ json: null }));
    try {
      parseCatalogPage(kind, json, origin, null);
      return kind;
    } catch {
      // not this kind
    }
  }
  throw new CatalogError(
    "No public Shopify or WooCommerce product catalogue found at this address. Check the address is the shop's home page.",
  );
}

async function assertRobotsAllow(origin: string, path: string, signal?: AbortSignal) {
  const res = await fetch(`${origin}/robots.txt`, {
    headers: { "User-Agent": catalogUserAgent() },
    signal,
    cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return; // no robots.txt → allowed
  const text = (await res.text()).slice(0, 500_000);
  if (!robotsAllows(text, path, catalogUserAgent())) {
    throw new CatalogError("The store's robots.txt doesn't allow reading its product catalogue, so ReelFlow skips it.");
  }
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });

function toRows(websiteId: string, products: CatalogProduct[], now: string) {
  const byUrl = new Map<string, Database["public"]["Tables"]["products"]["Insert"]>();
  for (const p of products) {
    byUrl.set(p.url, {
      website_id: websiteId,
      product_name: p.name,
      brand: p.brand,
      category: p.category,
      description: p.description,
      price: p.price,
      currency: p.currency,
      image_url: p.imageUrl,
      product_url: p.url,
      external_id: p.externalId,
      available: p.available,
      extracted_at: now,
      removed_at: null,
    });
  }
  return [...byUrl.values()];
}

async function recordError(supabase: Db, websiteId: string, message: string) {
  await supabase.from("product_websites").update({ last_error: message.slice(0, 500) }).eq("id", websiteId);
}

/**
 * The catalog.sync job: read as many catalogue pages as fit in this attempt,
 * then queue the next page as a new job. A complete pass marks products the
 * store no longer lists as removed (kept, so Reel links survive).
 */
export async function syncCatalog(
  supabase: Db,
  { websiteId, page, startedAt }: { websiteId: string; page: number; startedAt: string },
  { signal, deadline, final }: { signal?: AbortSignal; deadline: number; final: boolean },
) {
  const { data: site, error } = await supabase
    .from("product_websites")
    .select("id, name, base_url, is_active, extraction_method, extraction_config")
    .eq("id", websiteId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the website: ${error.message}`);
  if (!site || !site.is_active) return { done: true, saved: 0 };

  // Mark the attempt first, so a store that keeps failing is retried daily, not every tick.
  if (page === 1) {
    await supabase.from("product_websites").update({ last_checked_at: new Date().toISOString() }).eq("id", websiteId);
  }

  try {
    const origin = site.base_url;
    const config = readCatalogConfig(site.extraction_config);
    let kind: CatalogKind;
    if (site.extraction_method === "shopify" || site.extraction_method === "woocommerce") {
      kind = site.extraction_method;
    } else if (config.detected) {
      kind = config.detected;
    } else {
      kind = await detectCatalog(origin, signal);
      await supabase
        .from("product_websites")
        .update({ extraction_config: { ...config, detected: kind } })
        .eq("id", websiteId);
    }

    await assertRobotsAllow(origin, catalogPath(kind, page), signal);

    let saved = 0;
    let current = page;
    let done = false;
    while (!done && Date.now() < deadline - 12_000) {
      if (current > MAX_PAGES) {
        done = true;
        break;
      }
      const { status, json } = await getJson(`${origin}${catalogPath(kind, current)}`, signal);
      if (status === 429 || status >= 500) throw new Error(`The store answered HTTP ${status}; trying again later`);
      if (json === null) {
        // Past the last page some stores answer 400/404 instead of an empty list.
        if (current > 1 && status >= 400 && status < 500) {
          done = true;
          break;
        }
        throw new CatalogError(`The store's catalogue didn't return products (HTTP ${status}).`);
      }
      let products: CatalogProduct[];
      try {
        products = parseCatalogPage(kind, json, origin, config.currency ?? null);
      } catch {
        throw new CatalogError("The store's catalogue changed format; try “Detect again”.");
      }
      if (products.length > 0) {
        const { error: upsertError } = await supabase
          .from("products")
          .upsert(toRows(websiteId, products, new Date().toISOString()), { onConflict: "website_id,product_url" });
        if (upsertError) throw new Error(`Could not save products: ${upsertError.message}`);
        saved += products.length;
      }
      if (products.length < PAGE_SIZE[kind]) done = true;
      else {
        current++;
        await sleep(PAGE_DELAY_MS, signal);
      }
    }

    if (!done) {
      await enqueueJob(
        "catalog.sync",
        { websiteId, page: current, startedAt },
        { dedupeKey: `catalog:${websiteId}:p${current}`, maxAttempts: 4 },
      );
      return { done: false, saved };
    }

    // Complete pass: anything not seen since this sync started is gone from the store.
    if (current <= MAX_PAGES) {
      await supabase
        .from("products")
        .update({ removed_at: new Date().toISOString() })
        .eq("website_id", websiteId)
        .is("removed_at", null)
        .lt("extracted_at", startedAt);
    }
    const { count } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("website_id", websiteId)
      .is("removed_at", null);
    await supabase
      .from("product_websites")
      .update({ last_success_at: new Date().toISOString(), last_error: null, product_count: count ?? 0 })
      .eq("id", websiteId);
    await logActivity(supabase, {
      level: "success",
      event: "catalog.synced",
      message: `Product catalogue updated: ${site.name}`,
      metadata: { detail: `${count ?? 0} products · ${kind === "shopify" ? "Shopify" : "WooCommerce"}` },
    });
    return { done: true, saved };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Store-side problems won't fix themselves on retry; network blips will.
    if (err instanceof CatalogError) {
      await recordError(supabase, websiteId, message);
      throw new PermanentJobError(message);
    }
    if (final) await recordError(supabase, websiteId, message);
    throw err;
  }
}

/** Active stores not synced in the last day (scheduled by the job runner). */
export async function enqueueStaleCatalogs(supabase: Db) {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { data } = await supabase
    .from("product_websites")
    .select("id")
    .eq("is_active", true)
    .or(`last_checked_at.is.null,last_checked_at.lt."${dayAgo}"`)
    .limit(5);
  for (const site of data ?? []) {
    await supabase.rpc("enqueue_job", {
      p_type: "catalog.sync",
      p_payload: { websiteId: site.id, page: 1, startedAt: new Date().toISOString() },
      p_dedupe_key: `catalog:${site.id}`,
      p_max_attempts: 4,
    });
  }
}
