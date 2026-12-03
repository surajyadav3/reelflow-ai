import {
  CalendarClock,
  CircleX,
  Film,
  Hourglass,
  LoaderCircle,
  ScanSearch,
} from "lucide-react";
import { StatCard } from "@/components/dashboard/stat-card";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import type { KpiRecent, OverviewKpis } from "@/types/overview";

const PERIOD = "in last 7 days";

function recentDelta(value: number | undefined) {
  return value ? { value, period: PERIOD } : undefined;
}

export function KpiGrid({ kpis, recent }: { kpis: OverviewKpis; recent: KpiRecent }) {
  return (
    <section
      aria-label="Key metrics"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <StatCard
        label="Total videos"
        value={kpis.totalVideos}
        icon={Film}
        iconClassName="bg-indigo-50 text-indigo-600"
        delta={recentDelta(recent.totalVideos)}
        hint="Detected in Google Drive"
      />
      <StatCard
        label="Awaiting processing"
        value={kpis.awaitingProcessing}
        icon={LoaderCircle}
        hint="Uploaded or being processed"
      />
      <StatCard
        label="Products identified"
        value={kpis.productsIdentified}
        icon={ScanSearch}
        hint="Matched to a configured website"
      />
      <StatCard
        label="Awaiting approval"
        value={kpis.awaitingApproval}
        icon={Hourglass}
        iconClassName="bg-amber-50 text-amber-700"
        hint="Ready for your review"
      />
      <StatCard
        label="Scheduled"
        value={kpis.scheduled}
        icon={CalendarClock}
        hint="Queued publications"
      />
      <StatCard
        label="Instagram Reels published"
        value={kpis.publishedInstagram}
        icon={InstagramIcon}
        iconClassName="bg-pink-50 text-pink-600"
        delta={recentDelta(recent.publishedInstagram)}
        hint="All time"
      />
      <StatCard
        label="Facebook Reels published"
        value={kpis.publishedFacebook}
        icon={FacebookIcon}
        iconClassName="bg-blue-50 text-blue-600"
        delta={recentDelta(recent.publishedFacebook)}
        hint="All time"
      />
      <StatCard
        label="Failed posts"
        value={kpis.failedPosts}
        icon={CircleX}
        iconClassName="bg-red-50 text-red-600"
        delta={recentDelta(recent.failedPosts)}
        upIsGood={false}
        hint="Retry from the Reels Library"
      />
    </section>
  );
}
