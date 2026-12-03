"use client";

import { BarChart3, Table2 } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DailyPublishing } from "@/types/overview";
import { cn } from "@/lib/utils";

const SERIES = [
  { key: "instagram", label: "Instagram", swatch: "bg-series-instagram" },
  { key: "facebook", label: "Facebook", swatch: "bg-series-facebook" },
] as const;

const PLOT_HEIGHT = 176; // px

function niceTicks(max: number): number[] {
  const top = Math.max(2, Math.ceil(max));
  const step = top <= 5 ? 1 : Math.ceil(top / 4);
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  if (ticks[ticks.length - 1] < top) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/**
 * Grouped bars: Reels published per day per platform.
 * Colour follows the platform; legend always shown; table view available
 * because the Instagram hue sits below 3:1 contrast on white.
 */
export function PublishingChart({ data }: { data: DailyPublishing[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const ticks = niceTicks(Math.max(...data.flatMap((d) => [d.instagram, d.facebook])));
  const top = ticks[ticks.length - 1];
  const totals = {
    instagram: data.reduce((s, d) => s + d.instagram, 0),
    facebook: data.reduce((s, d) => s + d.facebook, 0),
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Reels published</CardTitle>
          <CardDescription>
            Last 7 days · {totals.instagram} Instagram · {totals.facebook} Facebook
          </CardDescription>
        </div>
        <div
          role="group"
          aria-label="Chart view"
          className="flex rounded-lg border border-slate-200 p-0.5"
        >
          {(
            [
              { id: "chart", icon: BarChart3, label: "Chart" },
              { id: "table", icon: Table2, label: "Table" },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              aria-label={`${label} view`}
              onClick={() => setView(id)}
              className={cn(
                "rounded-md p-1.5 text-slate-500 transition-colors hover:text-slate-900",
                view === id && "bg-slate-100 text-slate-900",
              )}
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent>
        <ul className="mb-4 flex gap-4 text-xs text-slate-600" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", s.swatch)} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>

        {view === "chart" ? (
          <div className="flex gap-3">
            {/* y-axis ticks */}
            <div
              className="relative w-4 shrink-0 text-right text-[11px] text-slate-500 tabular-nums"
              style={{ height: PLOT_HEIGHT }}
              aria-hidden="true"
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute right-0 -translate-y-1/2"
                  style={{ top: `${100 - (t / top) * 100}%` }}
                >
                  {t}
                </span>
              ))}
            </div>

            <div className="min-w-0 flex-1">
              <div className="relative" style={{ height: PLOT_HEIGHT }}>
                {/* gridlines + baseline */}
                {ticks.map((t) => (
                  <div
                    key={t}
                    aria-hidden="true"
                    className={cn(
                      "absolute inset-x-0 h-px",
                      t === 0 ? "bg-chart-axis" : "bg-chart-grid",
                    )}
                    style={{ top: `${100 - (t / top) * 100}%` }}
                  />
                ))}

                {totals.instagram + totals.facebook === 0 ? (
                  <p className="absolute inset-0 z-10 flex items-center justify-center text-sm text-slate-500">
                    No Reels published in the last 7 days
                  </p>
                ) : null}

                <div className="absolute inset-0 flex">
                  {data.map((d) => (
                    <div
                      key={d.day}
                      tabIndex={0}
                      aria-label={`${d.day}: ${d.instagram} Instagram, ${d.facebook} Facebook`}
                      className="group relative flex flex-1 items-end justify-center gap-[2px] rounded-md outline-none hover:bg-slate-50/80 focus-visible:ring-2 focus-visible:ring-indigo-400"
                    >
                      {SERIES.map((s) => {
                        const v = d[s.key];
                        return (
                          <div
                            key={s.key}
                            className={cn("w-3 rounded-t sm:w-4", s.swatch)}
                            style={{ height: `${(v / top) * 100}%` }}
                          />
                        );
                      })}

                      {/* tooltip */}
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg group-hover:block group-focus-visible:block"
                      >
                        <p className="font-semibold text-slate-900">{d.day}</p>
                        {SERIES.map((s) => (
                          <p key={s.key} className="mt-1 flex items-center gap-1.5 text-slate-600">
                            <span className={cn("size-2 rounded-sm", s.swatch)} />
                            {s.label}
                            <span className="ml-auto pl-3 font-semibold text-slate-900 tabular-nums">
                              {d[s.key]}
                            </span>
                          </p>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* x-axis labels */}
              <div className="mt-2 flex text-[11px] text-slate-500" aria-hidden="true">
                {data.map((d) => (
                  <span key={d.day} className="flex-1 text-center">
                    {d.day}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 font-medium">Day</th>
                  <th className="py-2 text-right font-medium">Instagram</th>
                  <th className="py-2 text-right font-medium">Facebook</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {data.map((d) => (
                  <tr key={d.day} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 text-slate-700">{d.day}</td>
                    <td className="py-2 text-right text-slate-900">{d.instagram}</td>
                    <td className="py-2 text-right text-slate-900">{d.facebook}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
