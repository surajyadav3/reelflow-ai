import { CircleAlert, CircleCheck, CircleX, Clock } from "lucide-react";
import type { PlatformCheck, ReelValidation } from "@/lib/drive/types";
import { cn } from "@/lib/utils";

/** One platform's Reels eligibility: always icon + label, details beneath. */
export function Eligibility({
  validation,
  platform,
}: {
  validation: ReelValidation | null;
  platform: "instagram" | "facebook";
}) {
  const check: PlatformCheck | undefined = validation?.[platform];
  const pending = !validation || (validation.status === "pending" && check?.ok);

  let Icon = CircleCheck;
  let label = "Eligible";
  let tone = "text-emerald-700";
  let detail: string | undefined;

  if (check && !check.ok) {
    Icon = CircleX;
    label = "Not eligible";
    tone = "text-red-700";
    detail = check.errors[0];
  } else if (pending) {
    Icon = Clock;
    label = "Checking";
    tone = "text-slate-500";
    detail = "Waiting for Drive to finish processing";
  } else if (check && check.warnings.length > 0) {
    Icon = CircleAlert;
    label = "Eligible";
    tone = "text-amber-700";
    detail = check.warnings[0];
  }

  const all = check ? [...check.errors, ...check.warnings] : [];
  return (
    <div className="max-w-52 min-w-32" title={all.length > 1 ? all.join("\n") : undefined}>
      <p className={cn("flex items-center gap-1 text-xs font-medium", tone)}>
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {label}
      </p>
      {detail ? <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">{detail}</p> : null}
      {all.length > 1 ? (
        <p className="text-[11px] text-slate-400">+{all.length - 1} more</p>
      ) : null}
    </div>
  );
}
