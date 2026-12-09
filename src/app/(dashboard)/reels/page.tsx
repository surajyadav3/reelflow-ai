import { CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { CollectionsBar } from "@/components/reels/collections-bar";
import { DriveSourceCard } from "@/components/reels/drive-source-card";
import { LibraryFilters } from "@/components/reels/library-filters";
import { ReelsTable } from "@/components/reels/reels-table";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { getDataMode } from "@/lib/env";
import { cn } from "@/lib/utils";
import { getReelsLibrary } from "@/services/reels";
import { REEL_STATUSES, type ReelStatus } from "@/types/domain";
import type { LibraryFilters as Filters } from "@/types/reels";

export const metadata: Metadata = { title: MODULES.reels.title };

/** Outcome of the Google OAuth round trip (?drive=…). */
const NOTICES: Record<string, { tone: "success" | "warning" | "error"; text: string }> = {
  connected: { tone: "success", text: "Google Drive connected. Now paste the link to your Reels folder." },
  denied: { tone: "warning", text: "Google sign-in was cancelled. Nothing was connected." },
  scope_missing: {
    tone: "error",
    text: "ReelFlow needs the “See and download your Google Drive files” permission. Connect again and leave that box ticked.",
  },
  expired: { tone: "warning", text: "That sign-in took too long or was already used. Please connect again." },
  not_configured: { tone: "error", text: "Google OAuth isn't configured yet — see README → Google Drive setup." },
  error: { tone: "error", text: "Connecting Google Drive failed. Check the server log and try again." },
};

async function DriveNotice({ searchParams }: PageProps<"/reels">) {
  const { drive } = await searchParams;
  const notice = typeof drive === "string" ? NOTICES[drive] : undefined;
  if (!notice) return null;
  const Icon = notice.tone === "success" ? CircleCheck : notice.tone === "warning" ? Info : TriangleAlert;
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        notice.tone === "success" && "border-emerald-200 bg-emerald-50 text-emerald-800",
        notice.tone === "warning" && "border-amber-200 bg-amber-50 text-amber-900",
        notice.tone === "error" && "border-red-200 bg-red-50 text-red-700",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      {notice.text}
    </p>
  );
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const status = one(sp.status);
  const kind = one(sp.kind);
  const collection = one(sp.collection);
  return {
    q: one(sp.q).slice(0, 100),
    tag: one(sp.tag).toLowerCase().slice(0, 40) || null,
    collection: UUID.test(collection) ? collection : null,
    status: (REEL_STATUSES as readonly string[]).includes(status) ? (status as ReelStatus) : null,
    kind: kind === "video" || kind === "image" ? kind : null,
  };
}

async function ReelsLibraryContent({ searchParams }: PageProps<"/reels">) {
  await connection(); // request-time: relative times and live data
  const filters = parseFilters(await searchParams);
  const data = await getReelsLibrary(filters);
  const filtered = !!(filters.q || filters.tag || filters.collection || filters.status || filters.kind);
  const { now } = data;
  const hasFolder = data.drive.kind === "connected" && !!data.drive.folder;

  return (
    <div className="flex flex-col gap-6">
      <DriveSourceCard drive={data.drive} mode={data.mode} now={now} />
      <div className="flex flex-col gap-3">
        <LibraryFilters filters={data.filters} collections={data.collections} allTags={data.allTags} />
        <CollectionsBar collections={data.collections} activeId={data.filters.collection} mode={data.mode} />
      </div>
      <ReelsTable
        collections={data.collections}
        allTags={data.allTags}
        filtered={filtered}
        reels={data.reels}
        total={data.total}
        limit={data.limit}
        mode={data.mode}
        now={now}
        hasFolder={hasFolder}
      />
    </div>
  );
}

export default function ReelsPage(props: PageProps<"/reels">) {
  const preview = getDataMode() === "preview";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.reels.title}
        description={MODULES.reels.description}
        meta={preview ? <SampleDataBadge /> : null}
      />
      <Suspense fallback={null}>
        <DriveNotice {...props} />
      </Suspense>
      <Suspense
        fallback={
          <div className="flex flex-col gap-6">
            <Skeleton className="h-48 rounded-xl" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        }
      >
        <ReelsLibraryContent {...props} />
      </Suspense>
    </div>
  );
}
