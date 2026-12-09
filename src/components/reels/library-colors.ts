import type { CollectionSummary } from "@/types/reels";

/** Static class names so Tailwind keeps them. Text stays in ink colours; the dot carries identity. */
export const COLLECTION_DOT: Record<CollectionSummary["color"], string> = {
  slate: "bg-slate-400",
  indigo: "bg-indigo-500",
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  rose: "bg-rose-500",
  sky: "bg-sky-500",
  violet: "bg-violet-500",
};
