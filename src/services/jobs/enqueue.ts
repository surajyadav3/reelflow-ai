import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { JOBS, type JobPayload, type JobType } from "@/services/jobs/registry";
import type { Json } from "@/types/database";

type EnqueueOptions = {
  /** Run no earlier than this time (default: now). */
  runAt?: Date;
  /** Skip if a job with this key is already queued or running. */
  dedupeKey?: string;
  maxAttempts?: number;
  priority?: number;
};

/**
 * Queue a background job. Validates the payload against the job's schema
 * before it reaches the database. Returns the job id, or null if deduplicated.
 * Server-only: callers must have authorised the action (requireAdmin) first.
 */
export async function enqueueJob<T extends JobType>(
  type: T,
  payload: JobPayload<T>,
  options: EnqueueOptions = {},
): Promise<number | null> {
  const parsed = JOBS[type].schema.parse(payload) as Json;
  // Widen the generic so postgrest-js can match the function signature.
  const jobType: string = type;

  const { data, error } = await createAdminClient().rpc("enqueue_job", {
    p_type: jobType,
    p_payload: parsed,
    p_run_at: (options.runAt ?? new Date()).toISOString(),
    p_dedupe_key: options.dedupeKey, // omitted → SQL default (null)
    p_max_attempts: options.maxAttempts ?? 5,
    p_priority: options.priority ?? 0,
  });
  if (error) throw new Error(`enqueue_job failed: ${error.message}`);
  return data ?? null;
}
