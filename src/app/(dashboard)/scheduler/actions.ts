"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { zonedToUtc } from "@/lib/calendar/month";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { getTimezone } from "@/services/calendar";
import { approveReel, cancelPublication, reschedulePublication } from "@/services/publishing/queue";

export type ActionResult = { ok: boolean; message: string } | null;

const uuid = z.uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(/^\d{2}:\d{2}$/);

/** A picked day + time in the app timezone, at least a minute from now. */
async function pickedInstant(d: string, t: string): Promise<{ at: Date } | { error: string }> {
  if (!day.safeParse(d).success || !time.safeParse(t).success) return { error: "Pick a valid date and time." };
  const at = zonedToUtc(d, t, await getTimezone());
  if (!at) return { error: "Pick a valid date and time." };
  if (at.getTime() < Date.now() + 60_000) return { error: "Pick a time in the future." };
  if (at.getTime() > Date.now() + 365 * 86_400_000) return { error: "Pick a time within the next year." };
  return { at };
}

const label = (at: Date, tz: string) =>
  at.toLocaleString("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export async function reschedulePostAction(publicationId: string, d: string, t: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(publicationId).success) return { ok: false, message: "Unknown post." };
  const picked = await pickedInstant(d, t);
  if ("error" in picked) return { ok: false, message: picked.error };
  const supabase = createAdminClient();
  try {
    const moved = await reschedulePublication(supabase, publicationId, picked.at);
    if (!moved) return { ok: false, message: "Only scheduled posts can be moved." };
    const tz = await getTimezone();
    await logActivity(supabase, {
      event: "publish.rescheduled",
      message: `Post moved to ${label(picked.at, tz)}`,
      publication_id: publicationId,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: `Moved to ${label(picked.at, tz)}.` };
  } catch (err) {
    console.error("[scheduler] reschedule", err);
    return { ok: false, message: "Could not move the post." };
  }
}

export async function cancelPostAction(publicationId: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(publicationId).success) return { ok: false, message: "Unknown post." };
  const supabase = createAdminClient();
  try {
    const cancelled = await cancelPublication(supabase, publicationId);
    if (!cancelled) return { ok: false, message: "This post can't be cancelled any more." };
    await logActivity(supabase, {
      level: "warning",
      event: "publish.cancelled",
      message: "Scheduled post cancelled",
      publication_id: publicationId,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: "Post cancelled. It won't be published." };
  } catch (err) {
    console.error("[scheduler] cancel", err);
    return { ok: false, message: "Could not cancel the post." };
  }
}

/** Approve a waiting file for a chosen time (instead of the next free slot). */
export async function scheduleDraftAction(reelId: string, d: string, t: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!uuid.safeParse(reelId).success) return { ok: false, message: "Unknown item." };
  const picked = await pickedInstant(d, t);
  if ("error" in picked) return { ok: false, message: picked.error };
  const supabase = createAdminClient();
  try {
    const { count } = await approveReel(supabase, reelId, admin.id, new Date(), picked.at);
    if (count === 0) return { ok: false, message: "Nothing is waiting for approval on this item." };
    const tz = await getTimezone();
    await logActivity(supabase, {
      event: "publish.approved",
      message: `Approved for ${label(picked.at, tz)}`,
      reel_id: reelId,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: `Scheduled for ${label(picked.at, tz)}.` };
  } catch (err) {
    console.error("[scheduler] schedule draft", err);
    return { ok: false, message: "Could not schedule it." };
  }
}
