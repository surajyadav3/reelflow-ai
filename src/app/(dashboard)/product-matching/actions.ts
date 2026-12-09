"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logActivity } from "@/services/activity";
import { linkProduct, searchProducts, unlinkProduct, type ProductMatch } from "@/services/catalog/matching";

export type ActionResult = { ok: boolean; message: string } | null;

const uuid = z.uuid();

export async function searchProductsAction(query: string): Promise<ProductMatch[]> {
  await requireAdmin();
  if (typeof query !== "string") return [];
  // User-scoped client: RLS applies.
  return searchProducts(await createClient(), query.slice(0, 200), 8).catch(() => []);
}

export async function linkProductAction(reelId: string, productId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(reelId).success || !uuid.safeParse(productId).success) return { ok: false, message: "Unknown item." };
  const supabase = createAdminClient();
  try {
    const row = await linkProduct(supabase, reelId, productId, "manual", 1);
    if (!row) return { ok: false, message: "That file no longer exists." };
    await logActivity(supabase, {
      event: "product.linked",
      message: `Product linked: ${row.file_name}`,
      reel_id: reelId,
      metadata: { detail: `${row.products?.product_name ?? productId} · by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: `Linked to ${row.products?.product_name ?? "the product"}.` };
  } catch (err) {
    console.error("[matching] link", err);
    return { ok: false, message: "Could not link the product." };
  }
}

export async function unlinkProductAction(reelId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(reelId).success) return { ok: false, message: "Unknown item." };
  try {
    await unlinkProduct(createAdminClient(), reelId);
    refresh();
    return { ok: true, message: "Product unlinked." };
  } catch (err) {
    console.error("[matching] unlink", err);
    return { ok: false, message: "Could not unlink the product." };
  }
}
