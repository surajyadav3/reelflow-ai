"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { supportedTimezones } from "@/lib/time";
import { normaliseHashtags } from "@/lib/publishing/caption";
import { logActivity } from "@/services/activity";
import { enqueueJob } from "@/services/jobs/enqueue";
import { PLATFORMS } from "@/types/domain";

export type ActionResult = { ok: boolean; message: string } | null;

const settingsSchema = z.object({
  matchConfidenceThreshold: z.coerce
    .number({ error: "Enter a number." })
    .min(0.5, "Use at least 0.50 — lower values accept too many wrong matches.")
    .max(0.99, "Use at most 0.99."),
  timezone: z.string().refine((tz) => supportedTimezones().includes(tz), "Choose a valid timezone."),
  defaultPlatforms: z.array(z.enum(PLATFORMS)).min(1, "Select at least one platform."),
});

export async function updateAutomationSettings(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = settingsSchema.safeParse({
    matchConfidenceThreshold: formData.get("matchConfidenceThreshold"),
    timezone: formData.get("timezone"),
    defaultPlatforms: formData.getAll("defaultPlatforms"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid settings." };
  }

  // User-scoped client: RLS + column grants limit what can be changed.
  const supabase = await createClient();
  const { error } = await supabase
    .from("app_settings")
    .update({
      match_confidence_threshold: parsed.data.matchConfidenceThreshold,
      timezone: parsed.data.timezone,
      default_platforms: parsed.data.defaultPlatforms,
    })
    .eq("id", true);
  if (error) return { ok: false, message: `Could not save settings: ${error.message}` };

  await logActivity(supabase, {
    event: "settings.updated",
    message: "Automation settings updated",
    metadata: { detail: `by ${admin.email}` },
  });
  refresh();
  return { ok: true, message: "Settings saved." };
}

const publishingSchema = z.object({
  mode: z.enum(["auto", "approval"]),
  captionTemplate: z
    .string()
    .trim()
    .min(1, "The caption template can't be empty.")
    .max(2000, "Keep the template under 2,000 characters."),
  hashtags: z.string().max(1500),
  captionGuidelines: z.string().trim().max(1000, "Keep brand notes under 1,000 characters."),
  bestTime: z.boolean(),
  postSpacingMinutes: z.coerce
    .number({ error: "Enter the minutes between posts." })
    .int("Use whole minutes.")
    .min(0, "Use 0 or more minutes.")
    .max(1440, "Use at most 1,440 minutes (a day)."),
});

export async function updatePublishingSettings(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const parsed = publishingSchema.safeParse({
    mode: formData.get("mode"),
    captionTemplate: formData.get("captionTemplate"),
    hashtags: formData.get("hashtags") ?? "",
    captionGuidelines: formData.get("captionGuidelines") ?? "",
    bestTime: formData.get("bestTime") === "on",
    postSpacingMinutes: formData.get("postSpacingMinutes"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid settings." };
  }
  const hashtags = normaliseHashtags(parsed.data.hashtags);
  if (hashtags.length > 30) return { ok: false, message: "Instagram allows at most 30 hashtags." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("app_settings")
    .update({
      require_approval: parsed.data.mode === "approval",
      caption_template: parsed.data.captionTemplate,
      default_hashtags: hashtags,
      post_spacing_minutes: parsed.data.postSpacingMinutes,
      caption_guidelines: parsed.data.captionGuidelines,
      best_time_posting: parsed.data.bestTime,
    })
    .eq("id", true);
  if (error) return { ok: false, message: `Could not save: ${error.message}` };

  await logActivity(supabase, {
    event: "settings.updated",
    message: parsed.data.mode === "approval" ? "Posting set to: ask for approval" : "Posting set to: automatic",
    metadata: { detail: `by ${admin.email}` },
  });
  refresh();
  return { ok: true, message: "Publishing settings saved." };
}

export async function setPublishingPaused(paused: boolean): Promise<ActionResult> {
  const admin = await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").update({ publishing_paused: paused }).eq("id", true);
  if (error) return { ok: false, message: `Could not update: ${error.message}` };
  await logActivity(supabase, {
    level: paused ? "warning" : "info",
    event: paused ? "publish.paused" : "publish.resumed",
    message: paused ? "Posting paused" : "Posting resumed",
    metadata: { detail: `by ${admin.email}` },
  });
  refresh();
  return { ok: true, message: paused ? "Posting paused. Nothing new will go out." : "Posting resumed." };
}

export async function queueTestJob(): Promise<ActionResult> {
  const admin = await requireAdmin();
  try {
    const id = await enqueueJob(
      "system.ping",
      { requestedBy: admin.email },
      { dedupeKey: "system.ping", maxAttempts: 3 },
    );
    refresh();
    return id === null
      ? { ok: true, message: "A test job is already waiting to run." }
      : { ok: true, message: `Test job #${id} queued. It runs on the next tick (≤ 1 min).` };
  } catch (err) {
    console.error("[settings] queueTestJob", err);
    return { ok: false, message: "Could not queue the test job. Are the migrations applied?" };
  }
}
