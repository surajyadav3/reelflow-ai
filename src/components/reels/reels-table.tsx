import { CircleCheck, CircleX, Clock, ExternalLink, FolderX, Inbox, LoaderCircle, Image as ImageIcon, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { COLLECTION_DOT } from "@/components/reels/library-colors";
import { ReelDetailsDialog } from "@/components/reels/reel-details-dialog";
import { Eligibility } from "@/components/reels/eligibility";
import { PublishControls } from "@/components/reels/publish-controls";
import { ReelThumbnail } from "@/components/reels/reel-thumbnail";
import { InstagramIcon, FacebookIcon } from "@/components/shared/brand-icons";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { driveFileUrl } from "@/lib/drive/folder-id";
import type { DataMode } from "@/lib/env";
import { formatRelative } from "@/lib/time";
import { cn, formatBytes, formatCount, formatDuration } from "@/lib/utils";
import type { CollectionSummary, ReelPublication, ReelRow } from "@/types/reels";

const PUB_LABEL = {
  draft: { label: "Awaiting approval", icon: Clock, tone: "text-indigo-700" },
  scheduled: { label: "Scheduled", icon: Clock, tone: "text-blue-700" },
  publishing: { label: "Posting…", icon: LoaderCircle, tone: "text-blue-700" },
  published: { label: "Published", icon: CircleCheck, tone: "text-emerald-700" },
  failed: { label: "Failed", icon: CircleX, tone: "text-red-700" },
  cancelled: { label: "Cancelled", icon: CircleX, tone: "text-slate-500" },
} as const;

/** Publication result for one platform (replaces the eligibility check once planned). */
function PlatformCell({ reel, platform }: { reel: ReelRow; platform: "instagram" | "facebook" }) {
  const pubs = reel.publications.filter((p) => p.platform === platform);
  if (pubs.length === 0) return <Eligibility validation={reel.validation} platform={platform} />;
  return (
    <div className="max-w-52 min-w-32 space-y-1">
      {pubs.map((p: ReelPublication) => {
        const meta = PUB_LABEL[p.status];
        return (
          <div key={p.id}>
            <p className={cn("flex items-center gap-1 text-xs font-medium", meta.tone)}>
              <meta.icon className={cn("size-3.5 shrink-0", p.status === "publishing" && "animate-spin")} aria-hidden="true" />
              {p.permalink ? (
                <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 hover:underline">
                  {meta.label}
                  <ExternalLink className="size-3" aria-label="View post" />
                </a>
              ) : (
                meta.label
              )}
            </p>
            {p.status === "scheduled" && p.scheduledAt ? (
              <p className="text-[11px] text-slate-500">
                {new Date(p.scheduledAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </p>
            ) : null}
            {p.status === "failed" && p.lastError ? (
              <p className="line-clamp-2 text-[11px] leading-snug text-slate-500" title={p.lastError}>
                {p.lastError}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function aspectLabel(width: number | null, height: number | null) {
  if (!width || !height) return null;
  const r = width / height;
  if (Math.abs(r - 9 / 16) < 0.02) return "9:16";
  if (Math.abs(r - 16 / 9) < 0.05) return "16:9";
  if (Math.abs(r - 1) < 0.02) return "1:1";
  if (Math.abs(r - 4 / 5) < 0.02) return "4:5";
  return r < 1 ? "Vertical" : "Horizontal";
}

function needsAttention(reel: ReelRow) {
  return reel.removedFromDrive || reel.validation?.status === "issues";
}

export function ReelsTable({
  reels,
  total,
  limit,
  mode,
  now,
  hasFolder,
  collections = [],
  allTags = [],
  filtered = false,
}: {
  reels: ReelRow[];
  collections?: CollectionSummary[];
  allTags?: string[];
  /** Library filters are applied (changes the empty state and counts). */
  filtered?: boolean;
  total: number;
  limit: number;
  mode: DataMode;
  now: number;
  hasFolder: boolean;
}) {
  const attention = reels.filter(needsAttention).length;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Reels</CardTitle>
          <CardDescription>
            {total === 0
              ? "Newest first"
              : `${formatCount(total)} ${filtered ? "matching " : ""}file${total === 1 ? "" : "s"}${attention > 0 ? ` · ${attention} need attention` : ""}${total > limit ? ` · showing the latest ${limit}` : ""}`}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {reels.length === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState
              icon={Inbox}
              title={filtered ? "No files match these filters" : hasFolder ? "Nothing in the folder yet" : "No Reels yet"}
              description={
                filtered
                  ? "Clear the filters to see everything."
                  : hasFolder
                  ? "Add a video or photo to the watched Drive folder — it appears here within a minute."
                  : "Connect Google Drive and choose your Reels folder above."
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-slate-100 bg-slate-50/60 text-left text-xs text-slate-500">
                  <th scope="col" className="px-5 py-2.5 font-medium">File</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Length</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Format</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <InstagramIcon className="size-3.5" aria-hidden="true" />
                      Instagram
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      <FacebookIcon className="size-3.5" aria-hidden="true" />
                      Facebook
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-5 py-2.5 text-right font-medium">Detected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reels.map((reel) => {
                  const aspect = aspectLabel(reel.width, reel.height);
                  return (
                    <tr key={reel.id} className={cn("align-top", reel.removedFromDrive && "bg-slate-50/70")}>
                      <td className="px-5 py-3">
                        <div className="flex items-start gap-3">
                          <ReelThumbnail driveFileId={reel.driveFileId} mode={mode} />
                          <div className="min-w-0 max-w-64">
                            <a
                              href={mode === "live" ? driveFileUrl(reel.driveFileId) : undefined}
                              target="_blank"
                              rel="noreferrer"
                              className={cn(
                                "group inline-flex max-w-full items-center gap-1 font-medium text-slate-800",
                                mode === "live" && "hover:text-indigo-600",
                                reel.removedFromDrive && "text-slate-500",
                              )}
                              title={reel.fileName}
                            >
                              <span className="truncate">{reel.fileName}</span>
                              {mode === "live" ? (
                                <ExternalLink className="size-3 shrink-0 opacity-0 group-hover:opacity-100" aria-label="Open in Google Drive" />
                              ) : null}
                            </a>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {reel.mediaKind === "image" ? <ImageIcon className="mr-1 inline size-3 align-[-2px]" aria-label="Photo" /> : null}
                              {reel.mimeType.split("/")[1]!.replace("quicktime", "mov").toUpperCase()} ·{" "}
                              {formatBytes(reel.sizeBytes)}
                            </p>
                            {reel.caption?.hook ? (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-600 italic" title={reel.caption.summary ?? undefined}>
                                “{reel.caption.hook}”
                              </p>
                            ) : null}
                            {reel.product ? (
                              <a href={reel.product.url} target="_blank" rel="noreferrer" className="mt-1 flex max-w-full items-center gap-1 text-[11px] text-slate-600 hover:text-indigo-600">
                                <ShoppingBag className="size-3 shrink-0" aria-label="Product" />
                                <span className="truncate">{reel.product.name}</span>
                              </a>
                            ) : null}
                            {reel.tags.length || reel.collectionIds.length ? (
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                {collections
                                  .filter((c) => reel.collectionIds.includes(c.id))
                                  .map((c) => (
                                    <Link key={c.id} href={`/reels?collection=${c.id}`} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-1.5 text-[11px] text-slate-600 hover:border-indigo-300">
                                      <span className={cn("size-1.5 rounded-full", COLLECTION_DOT[c.color])} aria-hidden="true" />
                                      {c.name}
                                    </Link>
                                  ))}
                                {reel.tags.map((t) => (
                                  <Link key={t} href={`/reels?tag=${encodeURIComponent(t)}`} className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">
                                    #{t}
                                  </Link>
                                ))}
                              </div>
                            ) : null}
                            {reel.notes ? (
                              <p className="mt-1 line-clamp-1 text-[11px] text-slate-500" title={reel.notes}>
                                📝 {reel.notes}
                              </p>
                            ) : null}
                            <ReelDetailsDialog
                              reelId={reel.id}
                              fileName={reel.fileName}
                              tags={reel.tags}
                              notes={reel.notes}
                              collectionIds={reel.collectionIds}
                              collections={collections}
                              allTags={allTags}
                              mode={mode}
                            />
                            {reel.removedFromDrive ? (
                              <Badge tone="neutral" className="mt-1">
                                <FolderX />
                                Not in folder
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 tabular-nums text-slate-700">{reel.mediaKind === "image" ? "Photo" : formatDuration(reel.durationMs)}</td>
                      <td className="px-3 py-3 text-slate-700">
                        {reel.width && reel.height ? (
                          <>
                            <p className="tabular-nums">{reel.width}×{reel.height}</p>
                            <p className="text-xs text-slate-500">{aspect}</p>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <PlatformCell reel={reel} platform="instagram" />
                      </td>
                      <td className="px-3 py-3">
                        <PlatformCell reel={reel} platform="facebook" />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={reel.status} />
                        {reel.statusDetail ? (
                          <p className="mt-1 max-w-40 text-xs text-slate-500">{reel.statusDetail}</p>
                        ) : null}
                        {!reel.removedFromDrive ? <PublishControls reelId={reel.id} status={reel.status} mode={mode} /> : null}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap text-slate-500">
                        <time dateTime={reel.detectedAt}>{formatRelative(reel.detectedAt, now)}</time>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
