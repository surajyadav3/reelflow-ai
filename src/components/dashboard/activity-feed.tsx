import {
  CalendarClock,
  CircleCheck,
  CircleX,
  Cpu,
  Inbox,
  Info,
  ScanSearch,
  Settings,
  TriangleAlert,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { GoogleDriveIcon } from "@/components/shared/brand-icons";
import { EmptyState } from "@/components/shared/empty-state";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ActivityItem } from "@/types/overview";

type Style = { icon: LucideIcon | ComponentType<SVGProps<SVGSVGElement>>; className: string };

const LEVEL_STYLE: Record<ActivityItem["level"], Style> = {
  info: { icon: Info, className: "bg-slate-100 text-slate-600" },
  success: { icon: CircleCheck, className: "bg-emerald-50 text-emerald-600" },
  warning: { icon: TriangleAlert, className: "bg-amber-50 text-amber-700" },
  error: { icon: CircleX, className: "bg-red-50 text-red-600" },
};

const EVENT_STYLE: Record<string, Style> = {
  drive: { icon: GoogleDriveIcon, className: "bg-slate-100 text-slate-600" },
  product: { icon: ScanSearch, className: "bg-indigo-50 text-indigo-600" },
  content: { icon: WandSparkles, className: "bg-violet-50 text-violet-600" },
  schedule: { icon: CalendarClock, className: "bg-blue-50 text-blue-600" },
  settings: { icon: Settings, className: "bg-slate-100 text-slate-600" },
  system: { icon: Cpu, className: "bg-slate-100 text-slate-600" },
};

/** Warnings/errors and successes use the status style; otherwise the event family. */
function styleFor(item: ActivityItem): Style {
  if (item.level !== "info") return LEVEL_STYLE[item.level];
  return EVENT_STYLE[item.event.split(".")[0]] ?? LEVEL_STYLE.info;
}

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Recent activity</CardTitle>
          <CardDescription>Latest pipeline and publishing events</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No activity yet"
            description="Events appear here as Reels are detected, matched and published."
            className="py-4"
          />
        ) : (
          <ol className="relative space-y-4">
            {items.map((item, index) => {
              const style = styleFor(item);
              const Icon = style.icon;
              return (
                <li key={item.id} className="relative flex gap-3">
                  {index < items.length - 1 ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-8 bottom-[-1rem] left-[15px] w-px bg-slate-200"
                    />
                  ) : null}
                  <span
                    className={cn(
                      "relative flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white",
                      style.className,
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate text-sm font-medium text-slate-800">{item.title}</p>
                      <time
                        dateTime={item.at}
                        title={item.at ? new Date(item.at).toUTCString() : undefined}
                        className="shrink-0 text-xs text-slate-400"
                      >
                        {item.when}
                      </time>
                    </div>
                    {item.detail ? (
                      <p className="truncate text-xs text-slate-500">{item.detail}</p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
