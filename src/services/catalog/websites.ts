import "server-only";
import { requireAdmin } from "@/lib/auth";
import { getDataMode, type DataMode } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readCatalogConfig } from "@/services/catalog/sync";

export type WebsiteRow = {
  id: string;
  name: string;
  baseUrl: string;
  isActive: boolean;
  /** What the sync uses: the chosen method, or what auto-detect found. */
  platform: "Shopify" | "WooCommerce" | "Detecting…";
  currency: string | null;
  productCount: number;
  lastCheckedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  syncing: boolean;
};

export type CatalogProductRow = {
  id: string;
  name: string;
  url: string;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
  website: string;
  available: boolean | null;
  removed: boolean;
};

export type WebsitesPageData = {
  mode: DataMode;
  sites: WebsiteRow[];
  products: CatalogProductRow[];
  query: string;
  now: number;
};

/** Escape a search term for PostgREST ilike. */
export function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function getWebsitesPage(query = ""): Promise<WebsitesPageData> {
  const q = query.trim().slice(0, 100);
  if (getDataMode() === "preview") return { mode: "preview", sites: [], products: [], query: q, now: Date.now() };
  await requireAdmin();
  const supabase = await createClient();

  let productQuery = supabase
    .from("products")
    .select("id, product_name, product_url, image_url, price, currency, available, removed_at, product_websites(name)")
    .limit(48);
  productQuery = q
    ? productQuery.ilike("product_name", likePattern(q)).order("removed_at", { ascending: false, nullsFirst: true }).order("product_name")
    : productQuery.is("removed_at", null).order("updated_at", { ascending: false });

  const [sitesRes, productsRes, jobsRes] = await Promise.all([
    supabase
      .from("product_websites")
      .select("id, name, base_url, is_active, extraction_method, extraction_config, product_count, last_checked_at, last_success_at, last_error")
      .order("created_at"),
    productQuery,
    // jobs is service-role only; the caller is a verified admin.
    createAdminClient().from("jobs").select("payload").eq("type", "catalog.sync").in("status", ["queued", "running"]),
  ]);
  if (sitesRes.error) throw new Error(`Could not load websites: ${sitesRes.error.message}`);
  if (productsRes.error) throw new Error(`Could not load products: ${productsRes.error.message}`);

  const syncing = new Set((jobsRes.data ?? []).map((j) => (j.payload as { websiteId?: string }).websiteId));

  return {
    mode: "live",
    query: q,
    now: Date.now(),
    sites: sitesRes.data.map((s) => {
      const config = readCatalogConfig(s.extraction_config);
      const kind = s.extraction_method === "shopify" || s.extraction_method === "woocommerce" ? s.extraction_method : config.detected;
      return {
        id: s.id,
        name: s.name,
        baseUrl: s.base_url,
        isActive: s.is_active,
        platform: kind === "shopify" ? "Shopify" : kind === "woocommerce" ? "WooCommerce" : "Detecting…",
        currency: config.currency ?? null,
        productCount: s.product_count,
        lastCheckedAt: s.last_checked_at,
        lastSuccessAt: s.last_success_at,
        lastError: s.last_error,
        syncing: syncing.has(s.id),
      };
    }),
    products: productsRes.data.map((p) => ({
      id: p.id,
      name: p.product_name,
      url: p.product_url,
      imageUrl: p.image_url,
      price: p.price,
      currency: p.currency,
      website: p.product_websites?.name ?? "",
      available: p.available,
      removed: !!p.removed_at,
    })),
  };
}
