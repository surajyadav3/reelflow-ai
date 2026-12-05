import { Activity, CircleCheck, CircleX, Clock, Lock, LoaderCircle, Pause, Send, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AutomationForm } from "@/app/(dashboard)/settings/automation-form";
import { PauseButton, PublishingForm, type PublishingExtras } from "@/app/(dashboard)/settings/publishing-form";
import { TestJobButton } from "@/app/(dashboard)/settings/test-job-button";
import { IntegrationPill } from "@/components/shared/integration-pill";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { getDataMode, getGeminiConfig } from "@/lib/env";
import { describeHours } from "@/lib/publishing/best-time";
import { createClient } from "@/lib/supabase/server";
import { getPeakHours } from "@/services/publishing/queue";
import { getIntegrationStatuses } from "@/lib/integrations";
import { supportedTimezones } from "@/lib/time";
import { getAutomationSettings, getJobRunnerHealth } from "@/services/settings";

export const metadata: Metadata = { title: MODULES.settings.title };

/** The free-tier stack; each row can be upgraded later without code changes. */
const STACK = [
  { service: "Hosting", choice: "Vercel Hobby", note: "Non-commercial use; move to Pro when commercial" },
  { service: "Database & auth", choice: "Supabase Free", note: "500 MB Postgres, Auth, pg_cron" },
  { service: "Background jobs", choice: "Supabase pg_cron → /api/cron/tick", note: "No separate worker server" },
  { service: "Video storage", choice: "None — streamed from Drive", note: "Drive → server → Meta, nothing stored" },
  { service: "AI captions", choice: "Gemini free tier", note: "Watches each file via the free Files API (deleted after 48 h)" },
  { service: "Publishing", choice: "Meta Graph API", note: "Official API, free; Meta fetches files via signed links" },
];

const JOB_STATUS_TONE = {
  queued: "neutral",
  running: "info",
  completed: "success",
  failed: "danger",
} as const;

async function AutomationSettingsLive() {
  const settings = await getAutomationSettings();
  return <AutomationForm settings={settings} timezones={supportedTimezones()} />;
}

async function PublishingLive() {
  const settings = await getAutomationSettings();
  const gemini = getGeminiConfig();
  const peak = await getPeakHours(await createClient(), { bestTime: true, timezone: settings.timezone });
  const extras: PublishingExtras = {
    ai: { on: !!gemini, model: gemini?.model ?? null },
    peak: {
      source: peak.source,
      label: `${describeHours(peak.hours, settings.timezone)} (${settings.timezone.replaceAll("_", " ")})`,
    },
  };
  return (
    <div className="space-y-5">
      <div
        className={
          settings.publishingPaused
            ? "flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3"
            : "flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3"
        }
      >
        <div className="flex items-start gap-2.5">
          {settings.publishingPaused ? (
            <Pause className="mt-0.5 size-4 text-amber-700" />
          ) : (
            <Send className="mt-0.5 size-4 text-emerald-600" />
          )}
          <div>
            <p className="text-sm font-medium text-slate-800">
              {settings.publishingPaused ? "Posting is paused" : "Posting is on"}
            </p>
            <p className="text-xs text-slate-500">
              {settings.publishingPaused
                ? "New files are still detected and queued; nothing is posted until you resume."
                : "Pause stops new posts immediately. Uploads already sent to Meta finish."}
            </p>
          </div>
        </div>
        <PauseButton paused={settings.publishingPaused} />
      </div>
      <PublishingForm settings={settings} extras={extras} />
    </div>
  );
}

async function JobRunnerLive() {
  const health = await getJobRunnerHealth();

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        {health.stale ? (
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" />
        ) : (
          <CircleCheck className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        )}
        <div>
          <p className="text-sm font-medium text-slate-800">
            {health.stale ? "Not ticking" : "Running"} · last tick {health.lastTickLabel}
          </p>
          <p className="text-xs text-slate-500">
            {health.stale
              ? "Locally, run `npm run jobs:dev`. In production, set the Vault secrets (see README)."
              : "Supabase pg_cron calls the runner every minute."}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-3 gap-3">
        {(
          [
            ["Queued", health.counts.queued, Clock],
            ["Running", health.counts.running, LoaderCircle],
            ["Failed", health.counts.failed, CircleX],
          ] as const
        ).map(([label, value, Icon]) => (
          <div key={label} className="rounded-lg border border-slate-200 px-3 py-2.5">
            <dt className="flex items-center gap-1.5 text-xs text-slate-500">
              <Icon className="size-3.5" />
              {label}
            </dt>
            <dd className="mt-1 text-lg font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-slate-500">Recent jobs</p>
          <TestJobButton />
        </div>
        {health.recent.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
            No jobs yet. Queue a test job to check the runner end to end.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {health.recent.map((job) => (
              <li key={job.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs text-slate-800">
                    #{job.id} {job.type}
                  </p>
                  {job.lastError ? (
                    <p className="truncate text-xs text-red-600" title={job.lastError}>
                      {job.lastError}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-slate-400">{job.when}</span>
                  <Badge tone={JOB_STATUS_TONE[job.status]}>{job.status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function PreviewNotice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-500">
      {children}
    </p>
  );
}

export default function SettingsPage() {
  const live = getDataMode() === "live";
  // Presence of credentials only — values never leave the server.
  const statuses = getIntegrationStatuses();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={MODULES.settings.title} description={MODULES.settings.description} />

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Integrations</CardTitle>
            <CardDescription>
              Shows whether credentials are present in the server environment. A live
              connection test is added with each integration’s phase.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-xs text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Integration</th>
                  <th className="px-5 py-2.5 font-medium">Phase</th>
                  <th className="px-5 py-2.5 font-medium">Environment variables</th>
                  <th className="px-5 py-2.5 text-right font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {statuses.map((s) => (
                  <tr key={s.id} className="align-top">
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-800">{s.name}</p>
                      <p className="mt-0.5 max-w-xs text-xs text-slate-500">{s.description}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{s.phase}</td>
                    <td className="px-5 py-3.5">
                      <ul className="flex flex-wrap gap-1.5">
                        {s.requiredEnv.map((name) => (
                          <li key={name}>
                            <code
                              className={
                                s.missingEnv.includes(name)
                                  ? "rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] text-amber-800"
                                  : "rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] text-emerald-800"
                              }
                            >
                              {name}
                            </code>
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <IntegrationPill status={s} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Publishing</CardTitle>
            <CardDescription>How files from the Drive folder are posted to Instagram and Facebook</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {live ? (
            <Suspense fallback={<Skeleton className="h-96" />}>
              <PublishingLive />
            </Suspense>
          ) : (
            <PreviewNotice>Editable once Supabase is configured.</PreviewNotice>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="h-fit">
          <CardHeader>
            <div>
              <CardTitle>Automation defaults</CardTitle>
              <CardDescription>Applied to newly detected Reels</CardDescription>
            </div>
            {!live ? (
              <Badge tone="neutral">
                <Lock />
                Read-only
              </Badge>
            ) : null}
          </CardHeader>
          <CardContent>
            {live ? (
              <Suspense fallback={<Skeleton className="h-72" />}>
                <AutomationSettingsLive />
              </Suspense>
            ) : (
              <PreviewNotice>
                Editable once Supabase is configured. Defaults: confidence threshold
                0.75, both platforms, UTC.
              </PreviewNotice>
            )}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <div>
              <CardTitle>Job runner</CardTitle>
              <CardDescription>Persistent Postgres queue with retries and backoff</CardDescription>
            </div>
            <Activity className="size-4 text-slate-400" />
          </CardHeader>
          <CardContent>
            {live ? (
              <Suspense fallback={<Skeleton className="h-72" />}>
                <JobRunnerLive />
              </Suspense>
            ) : (
              <PreviewNotice>
                Shows tick health, queue depth and recent jobs once Supabase is configured.
              </PreviewNotice>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Cost profile</CardTitle>
            <CardDescription>Free tiers only — $0/month to start</CardDescription>
          </div>
          <Badge tone="success">
            <CircleCheck />
            Free
          </Badge>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {STACK.map((row) => (
              <div
                key={row.service}
                className="grid grid-cols-[8rem_1fr] gap-3 border-b border-slate-100 py-2.5"
              >
                <dt className="text-xs font-medium text-slate-500">{row.service}</dt>
                <dd>
                  <p className="text-sm text-slate-800">{row.choice}</p>
                  <p className="text-xs text-slate-500">{row.note}</p>
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}
