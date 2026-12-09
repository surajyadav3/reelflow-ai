import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { Card } from "@/components/ui/card";
import { cn, formatCount } from "@/lib/utils";

type StatCardProps = {
  label: string;
  value: number;
  icon: LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;
  iconClassName?: string;
  delta?: { value: number; period: string };
  /** Whether an increase is good news (false for e.g. failed posts). */
  upIsGood?: boolean;
  hint?: string;
  /** Text shown instead of the number (e.g. "—" when the API has no value). */
  display?: string;
};

export function StatCard({
  label,
  value,
  icon: Icon,
  iconClassName,
  delta,
  upIsGood = true,
  hint,
  display,
}: StatCardProps) {
  const positive = delta ? delta.value > 0 === upIsGood : false;
  const DeltaIcon = delta && delta.value < 0 ? ArrowDownRight : ArrowUpRight;

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600",
            iconClassName,
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">
        {display ?? formatCount(value)}
      </p>
      {delta && delta.value !== 0 ? (
        <p className="mt-1.5 flex items-center gap-1 text-xs text-slate-500">
          <span
            className={cn(
              "inline-flex items-center gap-0.5 font-semibold",
              positive ? "text-emerald-700" : "text-red-700",
            )}
          >
            <DeltaIcon className="size-3.5" aria-hidden="true" />
            {delta.value > 0 ? "+" : "−"}
            {formatCount(Math.abs(delta.value))}
          </span>
          {delta.period}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
      ) : null}
    </Card>
  );
}
