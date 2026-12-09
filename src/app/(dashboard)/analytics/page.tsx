import { Bookmark, ChartNoAxesColumn, ExternalLink, Eye, Heart, Info, MessageCircle, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { RefreshAnalyticsButton } from "@/components/analytics/refresh-button";
import { StatCard } from "@/components/dashboard/stat-card";
import { ReelThumbnail } from "@/components/reels/reel-thumbnail";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { getDataMode } from "@/lib/env";
import { formatRelative } from "@/lib/time";
import { cn, formatMetric, formatPercent } from "@/lib/utils";
import { getAnalyticsPage, RANGES, SORTS, type AnalyticsData, type RangeDays, type SortKey } from "@/services/analytics-page";

export const metadata: Metadata = { title: MODULES.analytics.title };

const SORT_LABEL: Record<SortKey, string> = { views: "Views", reach: "Reach", likes: "Likes", engagement: "Engagement", date: "Newest" };
const PLATFORMS = [
  { value: "all", label: "All" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
] as const;

function hrefFor(data: Pick<AnalyticsData, "range" | "sort" | "platform">, change: Partial<{ range: RangeDays; sort: SortKey; platform: AnalyticsData["platform"] }>) {
  const next = { range: data.range, sort: data.sort, platform: data.platform, ...change };
  const params = new URLSearchParams();
  if (next.range !== 30) params.set("range", String(next.range));
  if (next.sort !== "views") params.set("sort", next.sort);
  if (next.platform !== "all") params.set("platform", next.platform);
  const qs = params.toString();
  return (qs ? `/analytics?${qs}` : "/analytics") as "/analytics";
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  href,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  href: (v: T) => "/analytics";
}) {
  return (
    <nav className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium" aria-label={label}>
      {options.map((o) => (
        <Link
          key={String(o.value)}
          href={href(o.value)}
          aria-current={o.value === value ? "page" : undefined}
          className={cn("rounded-md px-2.5 py-1 text-slate-600", o.value === value && "bg-white text-slate-900 shadow-sm")}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

async function AnalyticsContent({ searchParams }: PageProps<"/analytics">) {
  await connection();
  const sp = await searchParams;
  const range = (RANGES as readonly number[]).includes(Number(sp.range)) ? (Number(sp.range) as RangeDays) : 30;
  const sort = (SORTS as readonly string[]).includes(String(sp.sort)) ? (sp.sort as SortKey) : "views";
  const platform = sp.platform === "instagram" || sp.platform === "facebook" ? sp.platform : "all";
  const data = await getAnalyticsPage(range, sort, platform);
  const { totals } = data;
  const { now } = data;
  const tile = (v: number | null) => ({ value: v ?? 0, display: v === null ? "—" : undefined });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Segmented label="Time range" options={RANGES.map((r) => ({ value: r, label: `${r} days` }))} value={data.range} href={(r) => hrefFor(data, { range: r })} />
          <Segmented label="Platform" options={PLATFORMS} value={data.platform} href={(p) => hrefFor(data, { platform: p })} />
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-slate-500">{data.lastRefreshedAt ? `Updated ${formatRelative(data.lastRefreshedAt, now)}` : "Refreshed every 12 hours"}</p>
          <RefreshAnalyticsButton disabled={data.mode !== "live"} />
        </div>
      </div>

      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Posts" value={totals.posts} icon={ChartNoAxesColumn} hint={`Published in the last ${data.range} days`} />
        <StatCard label="Views" {...tile(totals.views)} icon={Eye} />
        <StatCard label="Reach" {...tile(totals.reach)} icon={Users} hint="Sum per post (people may repeat)" />
        <StatCard label="Likes + comments" {...tile(totals.likes === null && totals.comments === null ? null : (totals.likes ?? 0) + (totals.comments ?? 0))} icon={Heart} />
        <StatCard
          label="Engagement"
          value={0}
          display={totals.engagement === null ? "—" : formatPercent(totals.engagement, 1)}
          icon={MessageCircle}
          hint="Likes, comments, shares, saves per view"
        />
      </section>

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-end">
          <div>
            <CardTitle>Posts</CardTitle>
            <CardDescription>Numbers come from Instagram and Facebook. “—” means the platform doesn&apos;t report it for this post.</CardDescription>
          </div>
          <Segmented label="Sort by" options={SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))} value={data.sort} href={(s) => hrefFor(data, { sort: s })} />
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {data.posts.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState icon={ChartNoAxesColumn} title="No published posts in this period" description="Posts appear here once ReelFlow publishes them." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-xs text-slate-500">
                    <th scope="col" className="px-5 py-2.5 font-medium">Post</th>
                    {(["Views", "Reach", "Likes", "Comments", "Shares", "Saves", "Engagement"] as const).map((h) => (
                      <th key={h} scope="col" className="px-3 py-2.5 text-right font-medium">
                        {h === "Saves" ? (
                          <span className="inline-flex items-center gap-1">
                            <Bookmark className="size-3" aria-hidden="true" />
                            {h}
                          </span>
                        ) : (
                          h
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.posts.map((post) => {
                    const PlatformIcon = post.platform === "instagram" ? InstagramIcon : FacebookIcon;
                    return (
                      <tr key={post.id} className="align-middle">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            {post.driveFileId ? <ReelThumbnail driveFileId={post.driveFileId} mode={data.mode} /> : null}
                            <div className="min-w-0 max-w-72">
                              <p className="truncate font-medium text-slate-800" title={post.fileName}>
                                {post.fileName}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                                <PlatformIcon className="size-3" aria-label={post.platform === "instagram" ? "Instagram" : "Facebook"} />
                                <time dateTime={post.publishedAt}>{formatRelative(post.publishedAt, now)}</time>
                                {post.permalink ? (
                                  <a href={post.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline">
                                    View <ExternalLink className="size-3" />
                                  </a>
                                ) : null}
                              </p>
                              {post.pending ? (
                                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                                  <Info className="size-3" />
                                  Numbers arrive within the hour
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        {[post.metrics.views, post.metrics.reach, post.metrics.likes, post.metrics.comments, post.metrics.shares, post.metrics.saves].map((v, i) => (
                          <td key={i} className={cn("px-3 py-3 text-right tabular-nums", v === null ? "text-slate-400" : "text-slate-800")}>
                            {formatMetric(v)}
                          </td>
                        ))}
                        <td className={cn("px-3 py-3 text-right tabular-nums", post.engagement === null ? "text-slate-400" : "text-slate-800")}>
                          {post.engagement === null ? "—" : formatPercent(post.engagement, 1)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AnalyticsPage(props: PageProps<"/analytics">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.analytics.title}
        description={MODULES.analytics.description}
        meta={getDataMode() === "preview" ? <SampleDataBadge /> : null}
      />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6">
            <Skeleton className="h-28 rounded-xl" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        }
      >
        <AnalyticsContent {...props} />
      </Suspense>
    </div>
  );
}
