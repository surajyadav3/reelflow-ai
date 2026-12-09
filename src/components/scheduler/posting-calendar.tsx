"use client";

import { CalendarCheck, ExternalLink, GripVertical, LoaderCircle, Send, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useState, useTransition, type DragEvent } from "react";
import { toast } from "sonner";
import { publishNowAction } from "@/app/(dashboard)/reels/actions";
import {
  cancelPostAction,
  reschedulePostAction,
  scheduleDraftAction,
  type ActionResult,
} from "@/app/(dashboard)/scheduler/actions";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import type { CalendarData, CalendarDraft, CalendarItem } from "@/services/calendar";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const STATUS_STYLE: Record<CalendarItem["status"], { chip: string; label: string }> = {
  scheduled: { chip: "border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100", label: "Scheduled" },
  publishing: { chip: "border-indigo-200 bg-indigo-50 text-indigo-900", label: "Posting…" },
  published: { chip: "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100", label: "Published" },
  failed: { chip: "border-red-200 bg-red-50 text-red-900 hover:bg-red-100", label: "Failed" },
};

const fieldClass =
  "rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

function PlatformIcon({ platform, className }: { platform: "instagram" | "facebook"; className?: string }) {
  const Icon = platform === "instagram" ? InstagramIcon : FacebookIcon;
  return <Icon className={cn("size-3 shrink-0", className)} aria-label={platform === "instagram" ? "Instagram" : "Facebook"} />;
}

function ItemDetails({ item, live, onDone }: { item: CalendarItem; live: boolean; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [day, setDay] = useState(item.day);
  const [time, setTime] = useState(item.time);
  const run = (action: () => Promise<ActionResult>) =>
    live
      ? startTransition(async () => {
          const result = await action();
          report(result);
          if (result?.ok) onDone();
        })
      : toast.info("Sample data — nothing was changed.");

  return (
    <div className="space-y-3">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <PlatformIcon platform={item.platform} />
          {STATUS_STYLE[item.status].label} · {item.day} {item.time}
        </p>
        <p className="mt-1 text-sm font-medium break-words text-slate-900">{item.fileName}</p>
        {item.captionPreview ? <p className="mt-1 line-clamp-3 text-xs text-slate-600 italic">“{item.captionPreview}”</p> : null}
        {item.status === "failed" && item.lastError ? <p className="mt-1 text-xs text-red-700">{item.lastError}</p> : null}
        {item.permalink ? (
          <a href={item.permalink} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline">
            View post <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
      {item.status === "scheduled" ? (
        <>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="space-y-1 text-[11px] font-medium text-slate-600">
              <span className="block">Date</span>
              <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={fieldClass} />
            </label>
            <label className="space-y-1 text-[11px] font-medium text-slate-600">
              <span className="block">Time</span>
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldClass} />
            </label>
            <Button size="sm" disabled={pending || (day === item.day && time === item.time)} onClick={() => run(() => reschedulePostAction(item.id, day, time))}>
              {pending ? <LoaderCircle className="animate-spin" /> : <CalendarCheck />}
              Move
            </Button>
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => publishNowAction(item.reelId))}>
              <Send />
              Post now
            </Button>
            <ConfirmDialog
              trigger={
                <Button size="sm" variant="ghost" disabled={pending}>
                  <X />
                  Cancel post
                </Button>
              }
              title="Cancel this post?"
              description={`It won't be published to ${item.platform === "instagram" ? "Instagram" : "Facebook"}. The file stays in your Drive folder.`}
              confirmLabel="Cancel post"
              cancelLabel="Keep it"
              destructive
              onConfirm={() => run(() => cancelPostAction(item.id))}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

function CalendarChip({ item, live, onDragStart }: { item: CalendarItem; live: boolean; onDragStart: (e: DragEvent, item: CalendarItem) => void }) {
  const [open, setOpen] = useState(false);
  const draggable = live && item.status === "scheduled";
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          draggable={draggable}
          onDragStart={(e) => onDragStart(e, item)}
          title={`${item.time} · ${item.fileName}${draggable ? " — drag to another day" : ""}`}
          className={cn(
            "flex w-full items-center gap-1 rounded-md border px-1.5 py-1 text-left text-[11px] leading-tight",
            STATUS_STYLE[item.status].chip,
            draggable && "cursor-grab active:cursor-grabbing",
          )}
        >
          {draggable ? <GripVertical className="-ml-0.5 size-3 shrink-0 opacity-40" aria-hidden="true" /> : null}
          <PlatformIcon platform={item.platform} />
          <span className="font-semibold tabular-nums">{item.time}</span>
          <span className="truncate">{item.fileName}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          collisionPadding={12}
          className="z-50 w-80 rounded-xl border border-slate-200 bg-white p-4 shadow-xl outline-none"
        >
          <ItemDetails item={item} live={live} onDone={() => setOpen(false)} />
          <Popover.Arrow className="fill-white" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function PostingCalendar({ data }: { data: CalendarData }) {
  const live = data.mode === "live";
  const [dragging, setDragging] = useState<CalendarItem | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const month = data.month;

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of data.items) byDay.set(item.day, [...(byDay.get(item.day) ?? []), item]);

  const onDragStart = (e: DragEvent, item: CalendarItem) => {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", item.id);
    setDragging(item);
  };
  const canDrop = (day: string) => !!dragging && day >= data.today && day !== dragging.day;
  const onDrop = (day: string) => {
    const item = dragging;
    setDragging(null);
    setOverDay(null);
    if (!item || !canDrop(day)) return;
    startTransition(async () => report(await reschedulePostAction(item.id, day, item.time)));
  };

  return (
    <div className={cn("relative", pending && "pointer-events-none opacity-70")}>
      {pending ? <LoaderCircle className="absolute top-2 right-2 z-10 size-4 animate-spin text-indigo-600" /> : null}
      <div className="grid grid-cols-7 border-b border-slate-100 text-center text-[11px] font-medium tracking-wide text-slate-500 uppercase">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {data.weeks.flat().map((day) => {
          const items = byDay.get(day) ?? [];
          const inMonth = day.startsWith(month);
          const isToday = day === data.today;
          return (
            <div
              key={day}
              onDragOver={(e) => {
                if (canDrop(day)) {
                  e.preventDefault();
                  setOverDay(day);
                }
              }}
              onDragLeave={() => setOverDay((d) => (d === day ? null : d))}
              onDrop={(e) => {
                e.preventDefault();
                onDrop(day);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOverDay(null);
              }}
              className={cn(
                "min-h-28 border-r border-b border-slate-100 p-1.5 [&:nth-child(7n)]:border-r-0",
                !inMonth && "bg-slate-50/60",
                day < data.today && "bg-slate-50/40",
                overDay === day && "bg-indigo-50 ring-2 ring-indigo-300 ring-inset",
              )}
            >
              <p
                className={cn(
                  "mb-1 flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                  inMonth ? "text-slate-700" : "text-slate-400",
                  isToday && "bg-indigo-600 font-semibold text-white",
                )}
              >
                {Number(day.slice(8))}
              </p>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {items.map((item) => (
                  <CalendarChip key={item.id} item={item} live={live} onDragStart={onDragStart} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function nextHour(today: string) {
  const h = Math.min(new Date().getHours() + 1, 23);
  return { day: today, time: `${String(h).padStart(2, "0")}:00` };
}

function DraftRow({ draft, today, live }: { draft: CalendarDraft; today: string; live: boolean }) {
  const initial = nextHour(today);
  const [day, setDay] = useState(initial.day);
  const [time, setTime] = useState(initial.time);
  const [pending, startTransition] = useTransition();
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-1.5">
        {draft.platforms.map((p) => (
          <PlatformIcon key={p} platform={p} className="size-3.5 text-slate-500" />
        ))}
        <p className="truncate text-sm font-medium text-slate-800" title={draft.fileName}>
          {draft.fileName}
        </p>
      </div>
      {draft.captionPreview ? <p className="line-clamp-2 text-xs text-slate-500 italic">“{draft.captionPreview}”</p> : null}
      <div className="flex flex-wrap items-center gap-1.5">
        <input type="date" aria-label="Date" value={day} min={today} onChange={(e) => setDay(e.target.value)} className={fieldClass} />
        <input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} className={fieldClass} />
        <ConfirmDialog
          trigger={
            <Button size="sm" disabled={pending || !live}>
              {pending ? <LoaderCircle className="animate-spin" /> : <CalendarCheck />}
              Schedule
            </Button>
          }
          title="Approve and schedule this post?"
          description={`It will be published publicly on ${day} at ${time}.`}
          confirmLabel="Approve & schedule"
          onConfirm={() => startTransition(async () => report(await scheduleDraftAction(draft.reelId, day, time)))}
        />
      </div>
    </li>
  );
}

export function DraftList({ drafts, today, live }: { drafts: CalendarDraft[]; today: string; live: boolean }) {
  return (
    <ul className="divide-y divide-slate-100">
      {drafts.map((d) => (
        <DraftRow key={d.reelId} draft={d} today={today} live={live} />
      ))}
    </ul>
  );
}
