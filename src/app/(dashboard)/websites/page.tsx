import { CircleAlert, ExternalLink, PackageSearch, Search, Store } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { AddWebsiteForm, fieldClass, WebsiteActions } from "@/components/catalog/website-controls";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SampleDataBadge } from "@/components/shared/sample-data-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { MODULES } from "@/config/navigation";
import { formatPrice } from "@/lib/catalog/format";
import { getDataMode } from "@/lib/env";
import { formatRelative } from "@/lib/time";
import { cn, formatCount } from "@/lib/utils";
import { getWebsitesPage } from "@/services/catalog/websites";

export const metadata: Metadata = { title: MODULES.websites.title };

async function WebsitesContent({ searchParams }: PageProps<"/websites">) {
  await connection();
  const { q } = await searchParams;
  const data = await getWebsitesPage(typeof q === "string" ? q : "");
  const { now } = data;
  const total = data.sites.reduce((n, s) => n + (s.isActive ? s.productCount : 0), 0);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Stores</CardTitle>
            <CardDescription>
              ReelFlow reads each store&apos;s public product list (Shopify or WooCommerce) once a day — no store login or API key. It respects robots.txt.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <AddWebsiteForm mode={data.mode} />
          {data.sites.length === 0 ? (
            <EmptyState
              icon={Store}
              title="No stores yet"
              description="Add the shop whose products appear in your videos. Captions can then name the product and Facebook posts link to its page."
            />
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {data.sites.map((site) => (
                <li key={site.id} className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between", !site.isActive && "bg-slate-50/70")}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-slate-900">{site.name}</p>
                      <Badge tone={site.platform === "Detecting…" ? "neutral" : "accent"}>{site.platform}</Badge>
                      {!site.isActive ? <Badge tone="neutral">Paused</Badge> : null}
                      {site.currency ? <Badge tone="neutral">{site.currency}</Badge> : null}
                    </div>
                    <a href={site.baseUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600">
                      {site.baseUrl.replace("https://", "")}
                      <ExternalLink className="size-3" />
                    </a>
                    <p className="mt-1 text-xs text-slate-600">
                      {formatCount(site.productCount)} product{site.productCount === 1 ? "" : "s"}
                      {site.lastSuccessAt ? ` · updated ${formatRelative(site.lastSuccessAt, now)}` : site.lastCheckedAt ? " · first sync in progress" : ""}
                    </p>
                    {site.lastError ? (
                      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700">
                        <CircleAlert className="mt-px size-3.5 shrink-0" />
                        {site.lastError}
                      </p>
                    ) : null}
                  </div>
                  <WebsiteActions id={site.id} name={site.name} isActive={site.isActive} syncing={site.syncing} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-end">
          <div>
            <CardTitle>Products</CardTitle>
            <CardDescription>
              {data.query ? `Matching “${data.query}”` : `${formatCount(total)} products from active stores · newest first`}
            </CardDescription>
          </div>
          <form className="flex w-full gap-2 sm:w-72" role="search">
            <label htmlFor="q" className="sr-only">
              Search products
            </label>
            <input id="q" name="q" type="search" defaultValue={data.query} placeholder="Search products" className={fieldClass} />
            <button type="submit" className="rounded-lg border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50" aria-label="Search">
              <Search className="size-4" />
            </button>
          </form>
        </CardHeader>
        <CardContent>
          {data.products.length === 0 ? (
            <EmptyState
              icon={PackageSearch}
              title={data.query ? "No products match" : "No products yet"}
              description={data.query ? "Try a shorter word." : "Products appear here after the first sync."}
            />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {data.products.map((p) => (
                <li key={p.id} className={cn("overflow-hidden rounded-lg border border-slate-200", p.removed && "opacity-60")}>
                  <a href={p.url} target="_blank" rel="noreferrer" className="group block">
                    <div className="aspect-square bg-slate-100">
                      {p.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- third-party store CDN; no need to proxy through the optimizer
                        <img src={p.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-cover" />
                      ) : null}
                    </div>
                    <div className="p-2.5">
                      <p className="line-clamp-2 text-xs font-medium text-slate-800 group-hover:text-indigo-600">{p.name}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {[formatPrice(p.price, p.currency), p.available === false ? "Sold out" : null, p.removed ? "No longer on the store" : null]
                          .filter(Boolean)
                          .join(" · ") || p.website}
                      </p>
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function WebsitesPage(props: PageProps<"/websites">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={MODULES.websites.title}
        description={MODULES.websites.description}
        meta={getDataMode() === "preview" ? <SampleDataBadge /> : null}
      />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-96 rounded-xl" />
          </div>
        }
      >
        <WebsitesContent {...props} />
      </Suspense>
    </div>
  );
}
