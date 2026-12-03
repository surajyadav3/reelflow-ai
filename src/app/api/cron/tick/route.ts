import { createHash, timingSafeEqual } from "node:crypto";
import { getCronSecret, getDataMode } from "@/lib/env";
import { runTick } from "@/services/jobs/runner";

// Vercel: allow the tick to run up to 60 s (the runner budgets 50 s).
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = getCronSecret();
  const header = request.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash("sha256").update(header.slice(7)).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

/**
 * Called every minute by Supabase pg_cron (production) or `npm run jobs:dev`
 * (local). Authenticated with the CRON_SECRET bearer token.
 */
export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (getDataMode() !== "live") {
    return Response.json({ error: "Supabase is not configured" }, { status: 503 });
  }

  try {
    const summary = await runTick();
    return Response.json({ ok: true, ...summary });
  } catch (err) {
    console.error("[cron] tick failed", err);
    return Response.json({ ok: false, error: "Tick failed — see server logs" }, { status: 500 });
  }
}
