import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminEmails, getGoogleOAuthConfig } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { logActivity } from "@/services/activity";
import { hasPostsDueForMetrics } from "@/services/analytics";
import { enqueueStaleCatalogs } from "@/services/catalog/sync";
import { DeferJob, isJobType, JOBS, PermanentJobError, type JobContext } from "@/services/jobs/registry";
import type { Database, Tables } from "@/types/database";

const DEFAULT_JOB_TIMEOUT_MS = 20_000;
/** Don't start a job with less than this left in the tick budget. */
const MIN_JOB_WINDOW_MS = 15_000;

export type TickSummary = {
  claimed: number;
  completed: number;
  retrying: number;
  failed: number;
  deferred: number;
  durationMs: number;
};

/**
 * One scheduler tick (called every minute by pg_cron → /api/cron/tick).
 * Claims due jobs one at a time while there is time left in the budget, so a
 * tick never outlives the serverless function limit.
 */
export async function runTick({ budgetMs = 50_000 } = {}): Promise<TickSummary> {
  const started = Date.now();
  const supabase = createAdminClient();
  const summary: TickSummary = { claimed: 0, completed: 0, retrying: 0, failed: 0, deferred: 0, durationMs: 0 };

  await Promise.all([recordHeartbeat(supabase), syncAdminFlags(supabase), scheduleRecurring(supabase)]);

  const remaining = () => budgetMs - (Date.now() - started);
  while (remaining() >= MIN_JOB_WINDOW_MS) {
    const { data: jobs, error } = await supabase.rpc("claim_jobs", { p_limit: 1 });
    if (error) throw new Error(`claim_jobs failed: ${error.message}`);
    const job = jobs?.[0];
    if (!job) break;

    summary.claimed++;
    const outcome = await runJob(supabase, job, remaining());
    summary[outcome]++;
  }

  summary.durationMs = Date.now() - started;
  return summary;
}

async function runJob(
  supabase: SupabaseClient<Database>,
  job: Tables<"jobs">,
  remainingMs: number,
): Promise<"completed" | "retrying" | "failed" | "deferred"> {
  try {
    if (!isJobType(job.type)) throw new PermanentJobError(`Unknown job type "${job.type}"`);
    const definition = JOBS[job.type];

    const parsed = definition.schema.safeParse(job.payload);
    if (!parsed.success) {
      throw new PermanentJobError(`Invalid payload: ${parsed.error.issues[0]?.message ?? "unknown"}`);
    }

    // Never let a job outlive the tick (serverless functions have a hard limit).
    const timeoutMs = Math.min(definition.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS, remainingMs);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Timed out after ${timeoutMs / 1000}s`));
      }, timeoutMs);
    });

    try {
      await Promise.race([
        // The payload was parsed with this definition's own schema above.
        (definition.handler as (payload: unknown, ctx: JobContext) => Promise<void>)(parsed.data, {
          job,
          supabase,
          signal: controller.signal,
          deadline: Date.now() + timeoutMs,
        }),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }

    const { error } = await supabase.rpc("complete_job", { p_id: job.id });
    if (error) console.error(`[jobs] complete_job #${job.id} failed`, error.message);
    return "completed";
  } catch (err) {
    if (err instanceof DeferJob) {
      const { error } = await supabase.rpc("defer_job", {
        p_id: job.id,
        p_delay_seconds: Math.round(err.delaySeconds),
        p_note: err.message,
      });
      if (error) console.error(`[jobs] defer_job #${job.id} failed`, error.message);
      return "deferred";
    }
    const permanent = err instanceof PermanentJobError;
    const message = err instanceof Error ? err.message : String(err);
    const { data: status, error } = await supabase.rpc("fail_job", {
      p_id: job.id,
      p_error: message,
      p_retry: !permanent,
    });
    if (error) console.error(`[jobs] fail_job #${job.id} failed`, error.message);

    if (status === "failed") {
      await logActivity(supabase, {
        level: "error",
        event: "job.failed",
        message: `Background job ${job.type} failed`,
        metadata: { detail: message.slice(0, 300), job_id: job.id, attempts: job.attempts },
      });
      return "failed";
    }
    return "retrying";
  }
}

/**
 * Recurring work, queued each tick. Dedupe keys make this idempotent: while a
 * sync is queued or running, another isn't added.
 */
async function scheduleRecurring(supabase: SupabaseClient<Database>) {
  const enqueue = async (type: "drive.sync" | "publish.plan" | "insights.refresh" | "analytics.refresh") => {
    const { error } = await supabase.rpc("enqueue_job", {
      p_type: type,
      p_payload: {},
      p_dedupe_key: type,
      p_max_attempts: 3,
    });
    if (error) console.error(`[jobs] could not schedule ${type}`, error.message);
  };

  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const [drive, accounts, staleAudience, metricsDue] = await Promise.all([
    getGoogleOAuthConfig()
      ? supabase.from("integration_connections").select("connection_status, settings").eq("provider", "google_drive").maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("social_accounts")
      .select("id", { count: "exact", head: true })
      .eq("connection_status", "connected")
      .eq("publishing_enabled", true),
    supabase
      .from("social_accounts")
      .select("id", { count: "exact", head: true })
      .eq("platform", "instagram")
      .eq("connection_status", "connected")
      .or(`audience_updated_at.is.null,audience_updated_at.lt."${dayAgo}"`),
    hasPostsDueForMetrics(supabase).catch(() => false),
  ]);

  const folderId = (drive.data?.settings as { folder_id?: string } | null)?.folder_id;
  const jobs: Promise<void>[] = [];
  if (drive.data?.connection_status === "connected" && folderId) jobs.push(enqueue("drive.sync"));
  if ((accounts.count ?? 0) > 0) jobs.push(enqueue("publish.plan"));
  if ((staleAudience.count ?? 0) > 0) jobs.push(enqueue("insights.refresh"));
  if (metricsDue) jobs.push(enqueue("analytics.refresh"));
  jobs.push(enqueueStaleCatalogs(supabase).catch((err) => console.error("[jobs] could not schedule catalog.sync", err)));
  await Promise.all(jobs);
}

async function recordHeartbeat(supabase: SupabaseClient<Database>) {
  const { error } = await supabase
    .from("app_settings")
    .update({ last_tick_at: new Date().toISOString() })
    .eq("id", true);
  if (error) console.error("[jobs] heartbeat failed", error.message);
}

/**
 * Revoke database admin rights from anyone removed from ADMIN_EMAILS, so a
 * still-valid session can't keep reading data through the API.
 */
async function syncAdminFlags(supabase: SupabaseClient<Database>) {
  const allowed = [...getAdminEmails()];
  let query = supabase.from("users").update({ is_admin: false }).eq("is_admin", true);
  if (allowed.length > 0) {
    const list = allowed.map((e) => `"${e.replaceAll('"', "")}"`).join(",");
    query = query.not("email", "in", `(${list})`);
  }
  const { error } = await query;
  if (error) console.error("[jobs] admin sync failed", error.message);
}
