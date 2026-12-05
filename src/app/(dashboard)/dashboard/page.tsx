import type { Metadata } from "next";
import { Suspense } from "react";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { ApprovalQueue } from "@/components/dashboard/approval-queue";
import { IntegrationHealth } from "@/components/dashboard/integration-health";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { OverviewSkeleton } from "@/components/dashboard/overview-skeleton";
import { PipelineBreakdown } from "@/components/dashboard/pipeline-breakdown";
import { PublishingChart } from "@/components/dashboard/publishing-chart";
import { SetupChecklist } from "@/components/dashboard/setup-checklist";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { MODULES } from "@/config/navigation";
import { getDataMode } from "@/lib/env";
import { getOverviewData } from "@/services/overview";

export const metadata: Metadata = { title: "Overview" };

/** Request-time data (session + live queries) streams in behind Suspense. */
async function OverviewContent() {
  const data = await getOverviewData();

  return (
    <div className="flex flex-col gap-6">
      <KpiGrid kpis={data.kpis} recent={data.recent} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <PublishingChart data={data.publishing} />
        </div>
        <PipelineBreakdown stages={data.pipeline} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ApprovalQueue
            items={data.approvals}
            mode={data.mode}
            confidenceThreshold={data.confidenceThreshold}
          />
        </div>
        <div className="flex flex-col gap-6">
          <ActivityFeed items={data.activity} />
          <IntegrationHealth />
        </div>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const preview = getDataMode() === "preview";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.overview.title}
        description={MODULES.overview.description}
        meta={preview ? <SampleDataBadge /> : null}
      />
      {!preview ? (
        <Suspense fallback={null}>
          <SetupChecklist />
        </Suspense>
      ) : null}
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewContent />
      </Suspense>
    </div>
  );
}
