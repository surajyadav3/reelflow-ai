/**
 * Best-time posting. Pure — unit tested.
 *
 * Source: Instagram's online_followers insight (IG User insights; ≥ 100 followers,
 * last 30 days). Meta doesn't document the timezone of its hour keys; they are
 * treated as US Pacific time, the convention Meta's insights have long used. If
 * that turns out wrong, only ONLINE_FOLLOWERS_TZ needs to change.
 */
export const ONLINE_FOLLOWERS_TZ = "America/Los_Angeles";

/** Fallback prime-time windows (local hours) when there's no audience data yet. */
export const DEFAULT_LOCAL_PEAK_HOURS = [12, 13, 19, 20, 21];

/** Hours between a timezone's local time and UTC on a date, e.g. +5.5 for Asia/Kolkata. */
export function tzOffsetHours(timeZone: string, date: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = part?.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  return sign * (Number(m[2]) + Number(m[3] ?? 0) / 60);
}

const mod24 = (h: number) => ((Math.floor(h) % 24) + 24) % 24;

type InsightsResponse = {
  data?: { name?: string; values?: { value?: Record<string, number> | number; end_time?: string }[] }[];
};

/**
 * online_followers → 24 weights indexed by UTC hour (average followers online),
 * or null when there's no usable data.
 */
export function parseOnlineFollowers(json: unknown, tz = ONLINE_FOLLOWERS_TZ): number[] | null {
  const values = (json as InsightsResponse)?.data?.find((d) => !d.name || d.name === "online_followers")?.values ?? [];
  const sums = new Array<number>(24).fill(0);
  const counts = new Array<number>(24).fill(0);
  for (const day of values) {
    if (!day.value || typeof day.value !== "object") continue;
    const date = day.end_time ? new Date(day.end_time) : new Date();
    const offset = tzOffsetHours(tz, date);
    for (const [hour, n] of Object.entries(day.value)) {
      const h = Number(hour);
      if (!Number.isInteger(h) || h < 0 || h > 23 || typeof n !== "number" || !Number.isFinite(n)) continue;
      const utc = mod24(h - offset);
      sums[utc] = (sums[utc] ?? 0) + n;
      counts[utc] = (counts[utc] ?? 0) + 1;
    }
  }
  const weights = sums.map((s, i) => (counts[i] ? s / counts[i]! : 0));
  return weights.some((w) => w > 0) ? weights.map((w) => Math.round(w * 10) / 10) : null;
}

/** Average several accounts' weights (each normalised so a big account doesn't drown a small one). */
export function combineAudiences(list: (number[] | null | undefined)[]): number[] | null {
  const valid = list.filter((w): w is number[] => Array.isArray(w) && w.length === 24 && Math.max(...w) > 0);
  if (valid.length === 0) return null;
  return Array.from({ length: 24 }, (_, h) => valid.reduce((sum, w) => sum + w[h]! / Math.max(...w), 0) / valid.length);
}

/** The strongest hours: within 85% of the peak, at least 3 and at most 6. */
export function peakHours(weights: number[]): number[] {
  const max = Math.max(...weights);
  if (!(max > 0)) return [];
  const ranked = weights.map((w, h) => ({ w, h })).sort((a, b) => b.w - a.w);
  const strong = ranked.filter((x) => x.w >= max * 0.85);
  return (strong.length >= 3 ? strong.slice(0, 6) : ranked.slice(0, 3)).map((x) => x.h).sort((a, b) => a - b);
}

/** Default windows in the app's timezone, as UTC hours. */
export function defaultPeakHoursUtc(timeZone: string, now = new Date()): number[] {
  const offset = tzOffsetHours(timeZone, now);
  // Half-hour offsets (e.g. India +5:30) round down to the hour that contains the local hour's start.
  return [...new Set(DEFAULT_LOCAL_PEAK_HOURS.map((h) => mod24(h - offset)))].sort((a, b) => a - b);
}

/** First moment at or after `earliest` that falls in one of the peak UTC hours. */
export function nextBestSlot(earliest: Date, peakUtcHours: number[]): Date {
  if (peakUtcHours.length === 0) return earliest;
  const allowed = new Set(peakUtcHours);
  if (allowed.has(earliest.getUTCHours())) return earliest;
  const t = new Date(earliest);
  t.setUTCMinutes(0, 0, 0);
  for (let i = 1; i <= 48; i++) {
    t.setUTCHours(t.getUTCHours() + 1);
    if (allowed.has(t.getUTCHours())) return new Date(t);
  }
  return earliest;
}

/** "7 pm, 8 pm, 9 pm" in a timezone, for the Settings page. */
export function describeHours(utcHours: number[], timeZone: string, now = new Date()): string {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: true });
  return utcHours
    .map((h) => {
      const d = new Date(now);
      d.setUTCHours(h, 0, 0, 0);
      return { label: fmt.format(d).replace(":00", ""), local: tzLocalHour(d, timeZone) };
    })
    .sort((a, b) => a.local - b.local)
    .map((x) => x.label)
    .join(", ");
}

function tzLocalHour(d: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" }).format(d));
}
