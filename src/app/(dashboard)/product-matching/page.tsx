import { ArrowRight, CircleAlert, ExternalLink, Image as ImageIcon, PackageCheck, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ProductSearch, SuggestionButton, UnlinkButton } from "@/components/catalog/product-picker";
import { ReelThumbnail } from "@/components/reels/reel-thumbnail";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { getDataMode } from "@/lib/env";
import { cn, formatCount } from "@/lib/utils";
import { getMatchingPage, type MatchingFilter } from "@/services/catalog/matching-page";

export const metadata: Metadata = { title: MODULES.matching.title };

const FILTERS: { value: MatchingFilter; label: string }[] = [
  { value: "unlinked", label: "Needs a product" },
  { value: "linked", label: "Linked" },
  { value: "all", label: "All" },
];

const SOURCE_LABEL = { filename: "Matched from file name", ai: "Found by AI", manual: "Linked by you" } as const;

async function MatchingContent({ searchParams }: PageProps<"/product-matching">) {
  await connection();
  const { show } = await searchParams;
  const filter: MatchingFilter = show === "linked" || show === "all" ? show : "unlinked";
  const data = await getMatchingPage(filter);

  return (
    <div className="flex flex-col gap-6">
      {data.mode === "live" && data.productCount === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-2 text-sm text-slate-700">
              <Store className="size-4 text-indigo-600" />
              Add your store first — ReelFlow only links products that really exist on your own websites.
            </p>
            <Button asChild size="sm">
              <Link href="/websites">
                Add a store
                <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-end">
          <div>
            <CardTitle>Files and their products</CardTitle>
            <CardDescription>
              When a file name clearly names a product (≥ {Math.round(data.threshold * 100)}% match) it&apos;s linked automatically before captions are written.
              Anything less is only suggested here. {formatCount(data.productCount)} products in the catalogue.
            </CardDescription>
          </div>
          <nav className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium" aria-label="Filter">
            {FILTERS.map((f) => (
              <Link
                key={f.value}
                href={f.value === "unlinked" ? "/product-matching" : `/product-matching?show=${f.value}`}
                aria-current={f.value === filter ? "page" : undefined}
                className={cn("rounded-md px-2.5 py-1 text-slate-600", f.value === filter && "bg-white text-slate-900 shadow-sm")}
              >
                {f.label}
              </Link>
            ))}
          </nav>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          {data.rows.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState
                icon={PackageCheck}
                title={filter === "unlinked" ? "Every file has a product" : "Nothing here yet"}
                description={filter === "unlinked" ? "New files from Drive show up here." : "Files appear once Drive is connected."}
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {data.rows.map((row) => (
                <li key={row.id} className="grid gap-4 px-5 py-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                  <div className="flex items-start gap-3">
                    <ReelThumbnail driveFileId={row.driveFileId} mode={data.mode} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800" title={row.fileName}>
                        {row.mediaKind === "image" ? <ImageIcon className="mr-1 inline size-3.5 align-[-2px] text-slate-500" aria-label="Photo" /> : null}
                        {row.fileName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">{row.captioned ? "Captions written — a new link applies to future captions" : "Not captioned yet"}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {row.linked ? (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="size-9 shrink-0 overflow-hidden rounded-md bg-white">
                            {row.linked.imageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element -- third-party store CDN
                              <img src={row.linked.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
                            ) : null}
                          </span>
                          <div className="min-w-0">
                            <a href={row.linked.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 text-xs font-medium text-slate-800 hover:text-indigo-600">
                              <span className="truncate">{row.linked.name}</span>
                              <ExternalLink className="size-3 shrink-0" />
                            </a>
                            <p className="text-[11px] text-slate-500">
                              {row.linked.source ? SOURCE_LABEL[row.linked.source] : "Linked"}
                              {row.linked.source === "filename" && row.linked.confidence !== null ? ` (${Math.round(row.linked.confidence * 100)}%)` : ""}
                              {row.linked.website ? ` · ${row.linked.website}` : ""}
                            </p>
                            {row.linked.removed ? (
                              <Badge tone="warning" className="mt-1">
                                <CircleAlert />
                                No longer on the store
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        <UnlinkButton reelId={row.id} mode={data.mode} />
                      </div>
                    ) : (
                      <>
                        {row.suggestions.length > 0 ? (
                          <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                            {row.suggestions.map((s) => (
                              <SuggestionButton key={s.id} reelId={row.id} product={s} mode={data.mode} />
                            ))}
                          </div>
                        ) : data.productCount > 0 ? (
                          <p className="text-xs text-slate-500">No suggestion from the file name.</p>
                        ) : null}
                        {data.productCount > 0 ? <ProductSearch reelId={row.id} mode={data.mode} /> : null}
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ProductMatchingPage(props: PageProps<"/product-matching">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.matching.title}
        description={MODULES.matching.description}
        meta={getDataMode() === "preview" ? <SampleDataBadge /> : null}
      />
      <Suspense fallback={<Skeleton className="h-[32rem] rounded-xl" />}>
        <MatchingContent {...props} />
      </Suspense>
    </div>
  );
}
