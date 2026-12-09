import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { DriveApiError } from "@/lib/google/drive";
import { logActivity } from "@/services/activity";
import { DriveReconnectRequired, markDriveError } from "@/services/drive/connection";
import { refreshReelMetadata, runChangesSync, runFullScan } from "@/services/drive/sync";
import { DeferJob, PermanentJobError } from "@/services/jobs/errors";
import { GeminiError } from "@/lib/ai/gemini";
import { CaptionUnavailable, fallBackToTemplate, generateCaptionsForReel } from "@/services/content/generate";
import { refreshPostMetrics } from "@/services/analytics";
import { syncCatalog } from "@/services/catalog/sync";
import { refreshAudienceHours } from "@/services/meta/insights";
import { planNewReels } from "@/services/publishing/queue";
import { runPublication } from "@/services/publishing/publish";
import type { Database, Tables } from "@/types/database";

export { DeferJob, PermanentJobError };

export type JobContext = {
  job: Tables<"jobs">;
  supabase: SupabaseClient<Database>;
  /** Aborted when the job exceeds its timeout — pass to fetch() calls. */
  signal: AbortSignal;
  /** Epoch ms when this attempt is cut off. */
  deadline: number;
};

type JobDefinition<S extends z.ZodType> = {
  schema: S;
  /** Hard limit per attempt. Keep well under the tick budget. */
  timeoutMs?: number;
  handler: (payload: z.output<S>, ctx: JobContext) => Promise<void>;
};

function defineJob<S extends z.ZodType>(definition: JobDefinition<S>) {
  return definition;
}

/**
 * Drive errors that retrying can't fix become permanent job failures and put
 * the connection into an error state the UI shows.
 */
async function withDriveErrors<T>(ctx: JobContext, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof DriveReconnectRequired) throw new PermanentJobError(err.message);
    if (err instanceof DriveApiError && !err.retryable) {
      const message =
        err.status === 404
          ? "The watched Drive folder no longer exists or isn't shared with this account"
          : err.message;
      await markDriveError(ctx.supabase, message);
      throw new PermanentJobError(message);
    }
    throw err;
  }
}

/**
 * Every background job type.
 */
export const JOBS = {
  /** Incremental Drive sync from the changes feed; scheduled every tick. */
  "drive.sync": defineJob({
    schema: z.object({}),
    timeoutMs: 40_000,
    handler: async (_payload, ctx) => {
      await withDriveErrors(ctx, () => runChangesSync(ctx.supabase, ctx.signal));
    },
  }),

  /** Full folder scan: after choosing a folder, or "Scan now". */
  "drive.scan": defineJob({
    schema: z.object({ requestedBy: z.email().optional() }),
    timeoutMs: 45_000,
    handler: async (_payload, ctx) => {
      const result = await withDriveErrors(ctx, () => runFullScan(ctx.supabase, ctx.signal));
      await logActivity(ctx.supabase, {
        level: "info",
        event: "drive.scan_completed",
        message: "Drive folder scanned",
        metadata: {
          detail: result.skipped
            ? result.skipped
            : `${result.added} new · ${result.updated} checked · ${result.removed} no longer in folder`,
        },
      });
    },
  }),

  /** Drive hadn't finished processing a video; re-read its metadata with backoff. */
  "drive.metadata": defineJob({
    schema: z.object({ driveFileId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/) }),
    handler: async ({ driveFileId }, ctx) => {
      const outcome = await withDriveErrors(ctx, () =>
        refreshReelMetadata(ctx.supabase, driveFileId, ctx.signal),
      );
      // Still processing: retry with backoff until attempts run out, then leave it pending.
      if (outcome === "pending" && ctx.job.attempts < ctx.job.max_attempts) {
        throw new Error("Drive is still processing this video");
      }
    },
  }),

  /** Turn new, checked files into scheduled posts or approval drafts. Every tick. */
  "publish.plan": defineJob({
    schema: z.object({}),
    timeoutMs: 30_000,
    handler: async (_payload, ctx) => {
      await planNewReels(ctx.supabase);
    },
  }),

  /** One post to one account; defers itself while Meta processes the upload. */
  "publish.run": defineJob({
    schema: z.object({ publicationId: z.uuid() }),
    timeoutMs: 50_000,
    handler: async ({ publicationId }, ctx) => {
      await runPublication(publicationId, ctx);
    },
  }),

  /** Gemini watches the video/photo and writes the captions; template on final failure. */
  "content.generate": defineJob({
    schema: z.object({ reelId: z.uuid() }),
    timeoutMs: 50_000,
    handler: async ({ reelId }, ctx) => {
      // Uploading a video to Gemini needs most of a tick; start at the top of the next one.
      if (ctx.deadline - Date.now() < 40_000) throw new DeferJob(1, "Waiting for a full tick");
      try {
        await generateCaptionsForReel(ctx.supabase, reelId, { signal: ctx.signal, deadline: ctx.deadline });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const worthRetrying =
          !(err instanceof CaptionUnavailable) && !(err instanceof GeminiError && !err.retryable);
        if (worthRetrying && ctx.job.attempts < ctx.job.max_attempts) throw err;
        await fallBackToTemplate(ctx.supabase, reelId, message);
      }
    },
  }),

  /** Daily: when Instagram followers are online, for best-time posting. */
  "insights.refresh": defineJob({
    schema: z.object({}),
    timeoutMs: 30_000,
    handler: async (_payload, ctx) => {
      await refreshAudienceHours(ctx.supabase, ctx.signal);
    },
  }),

  /** Read a store’s public product catalogue, a few pages per job (daily + "Sync now"). */
  "catalog.sync": defineJob({
    schema: z.object({
      websiteId: z.uuid(),
      page: z.number().int().min(1).max(1000).default(1),
      startedAt: z.iso.datetime({ offset: true }),
    }),
    timeoutMs: 45_000,
    handler: async (payload, ctx) => {
      await syncCatalog(ctx.supabase, payload, {
        signal: ctx.signal,
        deadline: ctx.deadline,
        final: ctx.job.attempts >= ctx.job.max_attempts,
      });
    },
  }),

  /** Views, reach, likes… for published posts (each post at most every 12 h). */
  "analytics.refresh": defineJob({
    schema: z.object({ requestedBy: z.email().optional() }),
    timeoutMs: 40_000,
    handler: async (_payload, ctx) => {
      await refreshPostMetrics(ctx.supabase, { signal: ctx.signal, deadline: ctx.deadline });
    },
  }),

  "system.ping": defineJob({
    schema: z.object({
      requestedBy: z.email().optional(),
      note: z.string().max(200).optional(),
    }),
    handler: async (payload, { supabase, job }) => {
      await logActivity(supabase, {
        level: "success",
        event: "system.ping",
        message: "Test job completed — the job runner is working",
        metadata: {
          detail: `Job #${job.id} · attempt ${job.attempts}${payload.requestedBy ? ` · requested by ${payload.requestedBy}` : ""}`,
        },
      });
    },
  }),
} satisfies Record<string, JobDefinition<z.ZodType>>;

export type JobType = keyof typeof JOBS;
export type JobPayload<T extends JobType> = z.input<(typeof JOBS)[T]["schema"]>;

export function isJobType(type: string): type is JobType {
  return Object.hasOwn(JOBS, type);
}
