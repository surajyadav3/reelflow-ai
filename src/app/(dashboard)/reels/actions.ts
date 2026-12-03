"use server";

import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { parseFolderId } from "@/lib/drive/folder-id";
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
