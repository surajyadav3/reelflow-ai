import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fileNameHint } from "@/lib/library/tags";
import { logActivity } from "@/services/activity";
import type { Database } from "@/types/database";

type Db = SupabaseClient<Database>;

export type ProductMatch = {
  id: string;
  name: string;
  url: string;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
  website: string;
  score: number;
};

export async function searchProducts(supabase: Db, query: string, limit = 5): Promise<ProductMatch[]> {
  const q = query.trim().slice(0, 200);
  if (q.length < 2) return [];
  const { data, error } = await supabase.rpc("match_products", { p_query: q, p_limit: limit });
  if (error) throw new Error(`Product search failed: ${error.message}`);
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.product_name,
    url: p.product_url,
    imageUrl: p.image_url ?? null,
    price: p.price ?? null,
    currency: p.currency ?? null,
    website: p.website_name,
    score: Number(p.score),
  }));
}

/** Best products for a file, from its name (free — no AI). */
export function suggestForFile(supabase: Db, fileName: string, limit = 3) {
  const hint = fileNameHint(fileName);
  return hint.length >= 3 ? searchProducts(supabase, hint, limit) : Promise.resolve([]);
}

export async function linkProduct(
  supabase: Db,
  reelId: string,
  productId: string,
  source: "manual" | "filename",
  confidence: number | null = null,
) {
  const { data, error } = await supabase
    .from("reels")
    .update({ product_id: productId, product_source: source, product_confidence: confidence })
    .eq("id", reelId)
    .select("id, file_name, products(product_name)")
    .maybeSingle();
  if (error) throw new Error(`Could not link the product: ${error.message}`);
  return data;
}

export async function unlinkProduct(supabase: Db, reelId: string) {
  const { error } = await supabase
    .from("reels")
    .update({ product_id: null, product_source: null, product_confidence: null })
    .eq("id", reelId);
  if (error) throw new Error(`Could not unlink the product: ${error.message}`);
}

/**
 * The product to mention in a file's captions: the linked one, or — when the
 * file name clearly names a catalogue product (score ≥ the match threshold in
 * Settings) — that product, linked automatically. Never guesses below the bar.
 */
export async function productForCaption(
  supabase: Db,
  reel: { id: string; file_name: string },
): Promise<{ name: string; url: string; store: string } | null> {
  const { data: row } = await supabase
    .from("reels")
    .select("product_id, products(product_name, product_url, removed_at, product_websites(name))")
    .eq("id", reel.id)
    .maybeSingle();
  const linked = row?.products;
  if (linked && !linked.removed_at) {
    return { name: linked.product_name, url: linked.product_url, store: linked.product_websites?.name ?? "the store" };
  }
  if (row?.product_id) return null; // linked to a product the store removed: don't swap it silently

  const [best] = await suggestForFile(supabase, reel.file_name, 1).catch(() => []);
  if (!best) return null;
  const { data: settings } = await supabase.from("app_settings").select("match_confidence_threshold").single();
  const threshold = Number(settings?.match_confidence_threshold ?? 0.75);
  if (best.score < threshold) return null;

  await linkProduct(supabase, reel.id, best.id, "filename", Math.min(best.score, 1));
  await logActivity(supabase, {
    level: "info",
    event: "product.matched",
    message: `Product matched from the file name: ${reel.file_name}`,
    reel_id: reel.id,
    metadata: { detail: `${best.name} (${Math.round(best.score * 100)}% match)` },
  });
  return { name: best.name, url: best.url, store: best.website };
}
