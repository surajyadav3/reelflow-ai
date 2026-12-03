"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { dropQueuedJobs, retryPublication } from "@/services/publishing/queue";

export type ActionResult = { ok: boolean; message: string } | null;

const id = z.uuid();

/** "Post here" switch. Account rows are service-role only for writes (tokens live there). */
export async function setAccountPublishing(accountId: string, enabled: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!id.safeParse(accountId).success) return { ok: false, message: "Unknown account." };
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("social_accounts")
    .update({ publishing_enabled: enabled })
    .eq("id", accountId)
    .select("platform, account_name")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "Could not update the account." };
  await logActivity(supabase, {
    event: "meta.account_updated",
    message: `${data.account_name}: posting ${enabled ? "on" : "off"}`,
    metadata: { detail: `by ${admin.email}` },
  });
  refresh();
  return { ok: true, message: enabled ? `New posts will go to ${data.account_name}.` : `${data.account_name} won't get new posts.` };
}

/**
 * Forget the Meta tokens. Rows stay (publication history keeps its account);
 * anything not yet posted is cancelled.
 */
export async function disconnectMeta(): Promise<ActionResult> {
  const admin = await requireAdmin();
  const supabase = createAdminClient();
  const { data: pending } = await supabase
    .from("publications")
    .update({ status: "cancelled", last_error: "Meta was disconnected" })
    .in("status", ["draft", "scheduled"])
    .select("id, reel_id");
  await dropQueuedJobs(supabase, (pending ?? []).map((p) => p.id));
  const { error } = await supabase
    .from("social_accounts")
    .update({
      encrypted_access_token: null,
      connection_status: "revoked",
      last_error: "Disconnected in ReelFlow",
      publishing_enabled: false,
    })
    .neq("connection_status", "revoked");
  if (error) return { ok: false, message: `Could not disconnect: ${error.message}` };
  // Back to "new" so they're planned again after reconnecting.
  const reelIds = [...new Set((pending ?? []).map((p) => p.reel_id))];
  if (reelIds.length) {
    await supabase
      .from("reels")
      .update({ status: "uploaded", status_detail: "Waiting for Instagram/Facebook to be reconnected" })
      .in("id", reelIds)
      .in("status", ["scheduled", "awaiting_approval"]);
  }
  await logActivity(supabase, {
    level: "warning",
    event: "meta.disconnected",
    message: "Instagram & Facebook disconnected",
    metadata: { detail: `by ${admin.email} · ${pending?.length ?? 0} pending posts cancelled` },
  });
  refresh();
  return { ok: true, message: "Disconnected. Tokens were deleted from ReelFlow." };
}

export async function retryPublicationAction(publicationId: string): Promise<ActionResult> {
  await requireAdmin();
  if (!id.safeParse(publicationId).success) return { ok: false, message: "Unknown post." };
  const ok = await retryPublication(createAdminClient(), publicationId);
  refresh();
  return ok
    ? { ok: true, message: "Retrying — it goes out on the next tick (≤ 1 min)." }
    : { ok: false, message: "Only failed posts can be retried." };
}
