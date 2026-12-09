import "server-only";
import { requireAdmin } from "@/lib/auth";
import { dayKey, monthGrid, timeKey, zonedToUtc } from "@/lib/calendar/month";
import { getDataMode, type DataMode } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type CalendarItem = {
  id: string;
  reelId: string;
  platform: "instagram" | "facebook";
  status: "scheduled" | "publishing" | "published" | "failed";
  /** YYYY-MM-DD and HH:MM in the app timezone. */
  day: string;
  time: string;
  at: string;
  fileName: string;
  driveFileId: string;
  mediaKind: "video" | "image";
  permalink: string | null;
  lastError: string | null;
  captionPreview: string | null;
};

export type CalendarDraft = {
  reelId: string;
  fileName: string;
  driveFileId: string;
  platforms: ("instagram" | "facebook")[];
  captionPreview: string | null;
};

export type CalendarData = {
  mode: DataMode;
  month: string;
  timezone: string;
  today: string;
  weeks: string[][];
  items: CalendarItem[];
  drafts: CalendarDraft[];
  paused: boolean;
};

const firstLine = (caption: string | null) => caption?.split("\n").find((l) => l.trim())?.slice(0, 140) ?? null;

/** month: "YYYY-MM", or null for the current month in the app timezone. */
export async function getCalendarMonth(requested: string | null): Promise<CalendarData> {
  if (getDataMode() === "preview") {
    const today = dayKey(new Date(), "UTC");
    const month = requested ?? today.slice(0, 7);
    return { mode: "preview", month, timezone: "UTC", today, weeks: monthGrid(month).days, items: [], drafts: [], paused: false };
  }
  await requireAdmin();
  const supabase = await createClient();
  const { data: settings, error: settingsError } = await supabase.from("app_settings").select("timezone, publishing_paused").single();
  if (settingsError) throw new Error(`Could not load settings: ${settingsError.message}`);
  const tz = settings.timezone;
  const month = requested ?? dayKey(new Date(), tz).slice(0, 7);
  const grid = monthGrid(month);

  const from = zonedToUtc(grid.first, "00:00", tz)!.toISOString();
  const lastDay = new Date(Date.parse(`${grid.last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const to = zonedToUtc(lastDay, "00:00", tz)!.toISOString();

  const fields = "id, reel_id, platform, status, scheduled_at, published_at, permalink, last_error, caption, reels(file_name, drive_file_id, media_kind)";
  const [pubsRes, draftsRes] = await Promise.all([
    supabase
      .from("publications")
      .select(fields)
      .in("status", ["scheduled", "publishing", "published", "failed"])
      .or(`and(scheduled_at.gte."${from}",scheduled_at.lt."${to}"),and(published_at.gte."${from}",published_at.lt."${to}")`)
      .order("scheduled_at")
      .limit(1000),
    supabase.from("publications").select(fields).eq("status", "draft").order("created_at").limit(100),
  ]);
  if (pubsRes.error) throw new Error(`Could not load the calendar: ${pubsRes.error.message}`);
  if (draftsRes.error) throw new Error(`Could not load drafts: ${draftsRes.error.message}`);

  const items: CalendarItem[] = [];
  for (const p of pubsRes.data) {
    const iso = p.status === "published" ? (p.published_at ?? p.scheduled_at) : (p.scheduled_at ?? p.published_at);
    if (!iso || !p.reels) continue;
    const at = new Date(iso);
    items.push({
      id: p.id,
      reelId: p.reel_id,
      platform: p.platform,
      status: p.status as CalendarItem["status"],
      day: dayKey(at, tz),
      time: timeKey(at, tz),
      at: at.toISOString(),
      fileName: p.reels.file_name,
      driveFileId: p.reels.drive_file_id,
      mediaKind: p.reels.media_kind === "image" ? "image" : "video",
      permalink: p.permalink,
      lastError: p.last_error,
      captionPreview: firstLine(p.caption),
    });
  }
  items.sort((a, b) => a.at.localeCompare(b.at));

  const drafts = new Map<string, CalendarDraft>();
  for (const p of draftsRes.data) {
    if (!p.reels) continue;
    const d = drafts.get(p.reel_id) ?? {
      reelId: p.reel_id,
      fileName: p.reels.file_name,
      driveFileId: p.reels.drive_file_id,
      platforms: [],
      captionPreview: firstLine(p.caption),
    };
    d.platforms.push(p.platform);
    drafts.set(p.reel_id, d);
  }

  return {
    mode: "live",
    month,
    timezone: tz,
    today: dayKey(new Date(), tz),
    weeks: grid.days,
    items,
    drafts: [...drafts.values()],
    paused: settings.publishing_paused,
  };
}

/** The app timezone, for actions converting a picked day + time into an instant. */
export async function getTimezone(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.from("app_settings").select("timezone").single();
  return data?.timezone ?? "UTC";
}
