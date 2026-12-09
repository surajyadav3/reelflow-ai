import { Search, X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { REEL_STATUSES } from "@/types/domain";
import type { CollectionSummary, LibraryFilters as Filters } from "@/types/reels";

const field =
  "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

const STATUS_LABEL: Partial<Record<(typeof REEL_STATUSES)[number], string>> = {
  uploaded: "New",
  content_generated: "Captioned",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  publishing: "Posting",
  published: "Published",
  failed: "Failed",
  rejected: "Rejected",
};

/** Plain GET form: filters live in the URL, so they survive reloads and links. */
export function LibraryFilters({ filters, collections, allTags }: { filters: Filters; collections: CollectionSummary[]; allTags: string[] }) {
  const active = !!(filters.q || filters.tag || filters.collection || filters.status || filters.kind);
  return (
    <form role="search" className="flex flex-wrap items-center gap-2" aria-label="Filter the library">
      <div className="relative min-w-48 flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-slate-400" />
        <input name="q" type="search" defaultValue={filters.q} placeholder="Search file names and notes" aria-label="Search" className={`${field} w-full pl-8`} />
      </div>
      <select name="tag" defaultValue={filters.tag ?? ""} aria-label="Tag" className={field}>
        <option value="">Any tag</option>
        {allTags.map((t) => (
          <option key={t} value={t}>
            #{t}
          </option>
        ))}
      </select>
      <select name="collection" defaultValue={filters.collection ?? ""} aria-label="Collection" className={field}>
        <option value="">Any collection</option>
        {collections.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select name="status" defaultValue={filters.status ?? ""} aria-label="Status" className={field}>
        <option value="">Any status</option>
        {Object.entries(STATUS_LABEL).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <select name="kind" defaultValue={filters.kind ?? ""} aria-label="Type" className={field}>
        <option value="">Videos & photos</option>
        <option value="video">Videos</option>
        <option value="image">Photos</option>
      </select>
      <Button type="submit" size="sm" variant="secondary">
        Apply
      </Button>
      {active ? (
        <Button asChild size="sm" variant="ghost">
          <Link href="/reels">
            <X />
            Clear
          </Link>
        </Button>
      ) : null}
    </form>
  );
}
