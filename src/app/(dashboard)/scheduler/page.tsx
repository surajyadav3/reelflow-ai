import { ChevronLeft, ChevronRight, Clock, PauseCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { DraftList, PostingCalendar } from "@/components/scheduler/posting-calendar";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { isMonthKey, monthLabel, shiftMonth } from "@/lib/calendar/month";
import { getDataMode } from "@/lib/env";
import { getCalendarMonth } from "@/services/calendar";

export const metadata: Metadata = { title: MODULES.scheduler.title };

async function CalendarContent({ searchParams }: PageProps<"/scheduler">) {
  await connection();
  const { month: requested } = await searchParams;
  const data = await getCalendarMonth(isMonthKey(requested) ? requested : null);
  const month = data.month;
  const counts = { scheduled: 0, published: 0, failed: 0 };
  for (const i of data.items) if (i.day.startsWith(month) && i.status in counts) counts[i.status as keyof typeof counts]++;
  const live = data.mode === "live";

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="overflow-hidden">
        <CardHeader className="flex-col border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-base">{monthLabel(month)}</CardTitle>
            <CardDescription>
              {counts.scheduled} scheduled · {counts.published} published{counts.failed ? ` · ${counts.failed} failed` : ""} · times in {data.timezone}
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button asChild size="sm" variant="ghost">
              <Link href={`/scheduler?month=${shiftMonth(month, -1)}`} aria-label="Previous month">
                <ChevronLeft />
              </Link>
            </Button>
            <Button asChild size="sm" variant="secondary">
              <Link href="/scheduler">Today</Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href={`/scheduler?month=${shiftMonth(month, 1)}`} aria-label="Next month">
                <ChevronRight />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <PostingCalendar data={data} />
      </Card>

      <div className="flex flex-col gap-6">
        {data.paused ? (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <PauseCircle className="mt-0.5 size-4 shrink-0" />
            <span>
              Posting is paused — scheduled posts wait until you resume in{" "}
              <Link href="/settings" className="font-medium underline">
                Settings
              </Link>
              .
            </span>
          </p>
        ) : null}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Waiting for approval</CardTitle>
              <CardDescription>Pick when each one goes out.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {data.drafts.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing waiting. With automatic posting on, new files are scheduled straight away.</p>
            ) : (
              <DraftList drafts={data.drafts} today={data.today} live={live} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 pt-5 text-xs text-slate-600">
            <p className="flex items-center gap-1.5 font-medium text-slate-800">
              <Clock className="size-3.5" />
              How the calendar works
            </p>
            <p>Drag a blue (scheduled) post to another day to keep its time, or click it to change the time, post now, or cancel.</p>
            <p>New files are placed automatically in the next good slot (when followers are online, spaced apart). Moving a post here overrides that.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function SchedulerPage(props: PageProps<"/scheduler">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.scheduler.title}
        description={MODULES.scheduler.description}
        meta={getDataMode() === "preview" ? <SampleDataBadge /> : null}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] rounded-xl" />}>
        <CalendarContent {...props} />
      </Suspense>
    </div>
  );
}
