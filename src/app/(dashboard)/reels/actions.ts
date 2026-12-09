"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { parseFolderId } from "@/lib/drive/folder-id";
import { isCollectionColor, normaliseTags } from "@/lib/library/tags";
import { DriveApiError, FOLDER_MIME } from "@/lib/google/drive";
import { revokeToken } from "@/lib/google/oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { DriveReconnectRequired, getDriveClient, updateDriveSettings } from "@/services/drive/connection";
import { enqueueJob } from "@/services/jobs/enqueue";
import { approveReel, publishReelNow, rejectReel } from "@/services/publishing/queue";

export type ActionResult = { ok: boolean; message: string } | null;

export async function setDriveFolder(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireAdmin();
  const folderId = parseFolderId(String(formData.get("folder") ?? ""));
  if (!folderId) {
    return { ok: false, message: "Paste a Google Drive folder link (drive.google.com/drive/folders/…)." };
  }

  const supabase = createAdminClient();
  try {
    const { client } = await getDriveClient(supabase);
    const folder = await client.getFile(folderId, "id,name,mimeType,trashed");
    if (folder.mimeType !== FOLDER_MIME) return { ok: false, message: "That link is a file, not a folder." };
    if (folder.trashed) return { ok: false, message: "That folder is in the trash." };

    // Watch from now on; the full scan below picks up what's already there.
    const pageToken = await client.getStartPageToken();
    await updateDriveSettings(supabase, {
      folder_id: folder.id,
      folder_name: folder.name,
      changes_page_token: pageToken,
    });
    await enqueueJob("drive.scan", { requestedBy: admin.email }, { dedupeKey: "drive.scan", priority: 10 });
    await logActivity(supabase, {
      level: "info",
      event: "drive.folder_selected",
      message: `Watching Drive folder “${folder.name}”`,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: `Watching “${folder.name}”. Scanning it now — Reels appear within a minute.` };
  } catch (err) {
    if (err instanceof DriveReconnectRequired) return { ok: false, message: err.message };
    if (err instanceof DriveApiError && (err.status === 404 || err.status === 403)) {
      return {
        ok: false,
        message: "Can't open that folder with the connected Google account. Check the link and sharing.",
      };
    }
    console.error("[drive] setDriveFolder", err);
    return { ok: false, message: "Couldn't reach Google Drive. Try again in a moment." };
  }
}

export async function scanDriveNow(): Promise<ActionResult> {
  const admin = await requireAdmin();
  try {
    const id = await enqueueJob(
      "drive.scan",
      { requestedBy: admin.email },
      { dedupeKey: "drive.scan", priority: 10 },
    );
    refresh();
    return id === null
      ? { ok: true, message: "A scan is already queued." }
      : { ok: true, message: "Scan queued — new Reels appear within a minute." };
  } catch (err) {
    console.error("[drive] scanDriveNow", err);
    return { ok: false, message: "Could not queue the scan." };
  }
}

export async function disconnectDrive(): Promise<ActionResult> {
  const admin = await requireAdmin();
  const supabase = createAdminClient();
  const { data: row } = await supabase
    .from("integration_connections")
    .select("id, encrypted_refresh_token")
    .eq("provider", "google_drive")
    .maybeSingle();
  if (!row) return { ok: true, message: "Google Drive is already disconnected." };

  // Revoke at Google too (best effort), so the token is dead everywhere.
  if (row.encrypted_refresh_token) {
    try {
      await revokeToken(decryptSecret(row.encrypted_refresh_token));
    } catch {
      // Undecryptable token: deleting it below is still the right outcome.
    }
  }
  const { error } = await supabase.from("integration_connections").delete().eq("id", row.id);
  if (error) return { ok: false, message: `Could not disconnect: ${error.message}` };
  await supabase.from("jobs").delete().like("type", "drive.%").eq("status", "queued");

  await logActivity(supabase, {
    level: "warning",
    event: "drive.disconnected",
    message: "Google Drive disconnected",
    metadata: { detail: `by ${admin.email} · existing Reels were kept` },
  });
  refresh();
  return { ok: true, message: "Google Drive disconnected. Existing Reels were kept." };
}

// ── Publishing (Phase 4) ─────────────────────────────────────────────────────

const reelId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export async function approveReelAction(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!reelId(id)) return { ok: false, message: "Unknown item." };
  const supabase = createAdminClient();
  try {
    const { scheduledAt, count } = await approveReel(supabase, id, admin.id);
    if (count === 0) return { ok: false, message: "Nothing is waiting for approval on this item." };
    await logActivity(supabase, {
      level: "info",
      event: "publish.approved",
      message: "Approved for posting",
      reel_id: id,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    const soon = scheduledAt.getTime() - Date.now() < 90_000;
    return {
      ok: true,
      message: soon
        ? "Approved — posting on the next tick (≤ 1 min)."
        : `Approved — scheduled for ${scheduledAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} (spacing between posts).`,
    };
  } catch (err) {
    console.error("[reels] approve", err);
    return { ok: false, message: "Could not approve. Try again." };
  }
}

export async function rejectReelAction(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!reelId(id)) return { ok: false, message: "Unknown item." };
  const supabase = createAdminClient();
  try {
    await rejectReel(supabase, id);
    await logActivity(supabase, {
      event: "publish.rejected",
      message: "Rejected — won't be posted",
      reel_id: id,
      metadata: { detail: `by ${admin.email}` },
    });
    refresh();
    return { ok: true, message: "Rejected. It won't be posted." };
  } catch (err) {
    console.error("[reels] reject", err);
    return { ok: false, message: "Could not reject. Try again." };
  }
}

export async function publishNowAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  if (!reelId(id)) return { ok: false, message: "Unknown item." };
  const moved = await publishReelNow(createAdminClient(), id);
  refresh();
  return moved
    ? { ok: true, message: "Posting on the next tick (≤ 1 min)." }
    : { ok: false, message: "Nothing is scheduled for this item." };
}

// ── Content library ──────────────────────────────────────────────────────────

export async function createCollection(name: string, color: string): Promise<ActionResult> {
  await requireAdmin();
  const clean = String(name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (!clean) return { ok: false, message: "Give the collection a name." };
  if (!isCollectionColor(color)) return { ok: false, message: "Unknown colour." };
  const { error } = await createAdminClient().from("collections").insert({ name: clean, color });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "A collection with that name already exists." };
    console.error("[library] create collection", error.message);
    return { ok: false, message: "Could not create the collection." };
  }
  refresh();
  return { ok: true, message: `Collection “${clean}” created.` };
}

export async function deleteCollection(id: string): Promise<ActionResult> {
  await requireAdmin();
  if (!reelId(id)) return { ok: false, message: "Unknown collection." };
  const { error } = await createAdminClient().from("collections").delete().eq("id", id);
  if (error) return { ok: false, message: "Could not delete the collection." };
  refresh();
  return { ok: true, message: "Collection deleted. The files themselves are untouched." };
}

/** Tags, notes and collections for one file (organising only — never posted). */
export async function updateReelDetails(
  id: string,
  details: { tags: string; notes: string; collectionIds: string[] },
): Promise<ActionResult> {
  await requireAdmin();
  if (!reelId(id)) return { ok: false, message: "Unknown item." };
  const tags = normaliseTags(String(details?.tags ?? ""));
  const notes = String(details?.notes ?? "").trim().slice(0, 2000) || null;
  const collectionIds = [...new Set(Array.isArray(details?.collectionIds) ? details.collectionIds : [])].filter(reelId).slice(0, 50);

  const supabase = createAdminClient();
  const { error } = await supabase.from("reels").update({ tags, notes }).eq("id", id);
  if (error) return { ok: false, message: "Could not save." };

  const { data: current } = await supabase.from("collection_reels").select("collection_id").eq("reel_id", id);
  const have = new Set((current ?? []).map((c) => c.collection_id));
  const remove = [...have].filter((c) => !collectionIds.includes(c));
  const add = collectionIds.filter((c) => !have.has(c));
  if (remove.length) await supabase.from("collection_reels").delete().eq("reel_id", id).in("collection_id", remove);
  if (add.length) {
    const { error: addError } = await supabase.from("collection_reels").insert(add.map((collection_id) => ({ collection_id, reel_id: id })));
    if (addError) return { ok: false, message: "Saved tags and notes, but a collection no longer exists." };
  }
  refresh();
  return { ok: true, message: "Saved." };
}
