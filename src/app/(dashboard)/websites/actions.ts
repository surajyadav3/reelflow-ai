"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { normaliseStoreUrl } from "@/lib/catalog/sources";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { readCatalogConfig } from "@/services/catalog/sync";
import { enqueueJob } from "@/services/jobs/enqueue";

export type ActionResult = { ok: boolean; message: string } | null;

const uuid = z.uuid();
const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-Z]{3})?$/, "Currency is a 3-letter code like INR or USD");

async function queueSync(websiteId: string) {
  return enqueueJob(
    "catalog.sync",
    { websiteId, page: 1, startedAt: new Date().toISOString() },
    { dedupeKey: `catalog:${websiteId}`, maxAttempts: 4, priority: 5 },
  );
}

export async function addWebsite(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const url = normaliseStoreUrl(String(formData.get("url") ?? ""));
  if (!url.ok) return { ok: false, message: url.error };
  const currency = currencySchema.safeParse(String(formData.get("currency") ?? ""));
  if (!currency.success) return { ok: false, message: currency.error.issues[0]!.message };
  const method = String(formData.get("method") ?? "auto");
  if (!["auto", "shopify", "woocommerce"].includes(method)) return { ok: false, message: "Unknown store type." };
  const name = String(formData.get("name") ?? "").trim().slice(0, 120) || new URL(url.origin).hostname.replace(/^www\./, "");

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("product_websites")
    .insert({
      name,
      base_url: url.origin,
      extraction_method: method as "auto" | "shopify" | "woocommerce",
      extraction_config: currency.data ? { currency: currency.data } : {},
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, message: "That store is already in the list." };
    console.error("[websites] add", error.message);
    return { ok: false, message: "Could not add the store." };
  }
  await queueSync(data.id);
  await logActivity(supabase, {
    event: "catalog.website_added",
    message: `Product website added: ${name}`,
    metadata: { detail: `${url.origin} · by ${admin.email}` },
  });
  refresh();
  return { ok: true, message: `Added ${name}. Reading its catalogue now — products appear within a minute or two.` };
}

export async function syncWebsiteNow(id: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, message: "Unknown store." };
  const jobId = await queueSync(id);
  refresh();
  return jobId === null
    ? { ok: true, message: "A sync for this store is already running." }
    : { ok: true, message: "Sync queued — updates within a minute or two." };
}

export async function setWebsiteActive(id: string, active: boolean): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, message: "Unknown store." };
  const supabase = createAdminClient();
  const { error } = await supabase.from("product_websites").update({ is_active: active }).eq("id", id);
  if (error) return { ok: false, message: "Could not update the store." };
  if (active) await queueSync(id);
  refresh();
  return { ok: true, message: active ? "Store enabled — syncing it now." : "Store paused. Its products aren't suggested any more." };
}

/** Forget the detected store type (e.g. the shop moved platform) and sync again. */
export async function redetectWebsite(id: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, message: "Unknown store." };
  const supabase = createAdminClient();
  const { data } = await supabase.from("product_websites").select("extraction_config").eq("id", id).maybeSingle();
  if (!data) return { ok: false, message: "Unknown store." };
  const { currency } = readCatalogConfig(data.extraction_config);
  await supabase
    .from("product_websites")
    .update({ extraction_method: "auto", extraction_config: currency ? { currency } : {}, last_error: null })
    .eq("id", id);
  await queueSync(id);
  refresh();
  return { ok: true, message: "Detecting the store type again and syncing." };
}

export async function deleteWebsite(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(id).success) return { ok: false, message: "Unknown store." };
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("product_websites").delete().eq("id", id).select("name").maybeSingle();
  if (error) return { ok: false, message: "Could not remove the store." };
  await supabase.from("jobs").delete().eq("type", "catalog.sync").eq("status", "queued").eq("payload->>websiteId", id);
  await logActivity(supabase, {
    level: "warning",
    event: "catalog.website_removed",
    message: `Product website removed: ${data?.name ?? id}`,
    metadata: { detail: `by ${admin.email} · its products were removed and unlinked from files` },
  });
  refresh();
  return { ok: true, message: "Store removed with its products." };
}
