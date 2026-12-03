import { Workflow } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PipelineStage } from "@/types/overview";
import { formatCount } from "@/lib/utils";

/**
 * Reels currently moving through the pipeline. "Published" is excluded from
 * the bars (it dwarfs every other stage) and reported as a total instead.
 * Single series → one hue, no legend; status is carried by icon + label.
 */
export function PipelineBreakdown({ stages }: { stages: PipelineStage[] }) {
  const published = stages.find((s) => s.status === "published")?.count ?? 0;
  const active = stages.filter((s) => s.status !== "published");
  const inFlight = active.reduce((sum, s) => sum + s.count, 0);
  const max = Math.max(1, ...active.map((s) => s.count));

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Processing pipeline</CardTitle>
          <CardDescription>
            {formatCount(inFlight)} Reels not yet published · {formatCount(published)}{" "}
            published all-time
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {inFlight === 0 ? (
          <EmptyState
            icon={Workflow}
            title={published === 0 ? "No Reels yet" : "Pipeline is clear"}
            description={
              published === 0
                ? "New videos in your Google Drive folder will show up here (Phase 3)."
                : "Every detected Reel has been published."
            }
          />
        ) : (
        <ul className="space-y-2.5">
          {active.map((stage) => (
            <li
              key={stage.status}
              className="grid grid-cols-[9.5rem_1fr_2rem] items-center gap-3"
              title={`${stage.count} Reels`}
            >
              <StatusBadge status={stage.status} className="justify-self-start" />
              <div className="h-2 rounded-full bg-slate-100" aria-hidden="true">
                {stage.count > 0 ? (
                  <div
                    className="h-2 rounded-full bg-series-facebook"
                    style={{ width: `${(stage.count / max) * 100}%` }}
                  />
                ) : null}
              </div>
              <span className="text-right text-sm font-medium text-slate-700 tabular-nums">
                {stage.count}
              </span>
            </li>
          ))}
        </ul>
        )}
      </CardContent>
    </Card>
  );
}
