"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { TRACK_DAYS } from "@/services/analytics";
import { enqueueJob } from "@/services/jobs/enqueue";

export type ActionResult = { ok: boolean; message: string } | null;

/** Re-read every tracked post's numbers now instead of waiting for the 12-hour refresh. */
export async function refreshAnalyticsNow(): Promise<ActionResult> {
  const admin = await requireAdmin();
  const supabase = createAdminClient();
  const since = new Date(Date.now() - TRACK_DAYS * 86_400_000).toISOString();
  const { error } = await supabase
    .from("publications")
    .update({ insights_refreshed_at: null })
    .eq("status", "published")
    .gte("published_at", since);
  if (error) return { ok: false, message: "Could not start the refresh." };
  await enqueueJob("analytics.refresh", { requestedBy: admin.email }, { dedupeKey: "analytics.refresh", maxAttempts: 3, priority: 5 });
  refresh();
  return { ok: true, message: "Refreshing from Instagram and Facebook — new numbers in a minute or two." };
}
