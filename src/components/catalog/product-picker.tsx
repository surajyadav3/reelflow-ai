"use client";

import { Link2, LoaderCircle, Search, Unlink } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  linkProductAction,
  searchProductsAction,
  unlinkProductAction,
  type ActionResult,
} from "@/app/(dashboard)/product-matching/actions";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/catalog/format";
import type { DataMode } from "@/lib/env";
import type { ProductMatch } from "@/services/catalog/matching";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

function ProductThumb({ src }: { src: string | null }) {
  return (
    <span className="size-9 shrink-0 overflow-hidden rounded-md bg-slate-100">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- third-party store CDN
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
      ) : null}
    </span>
  );
}

export function SuggestionButton({ reelId, product, mode }: { reelId: string; product: ProductMatch; mode: DataMode }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending || mode !== "live"}
      onClick={() => startTransition(async () => report(await linkProductAction(reelId, product.id)))}
      className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 p-1.5 pr-2.5 text-left hover:border-indigo-300 hover:bg-indigo-50/40 disabled:opacity-60"
    >
      <ProductThumb src={product.imageUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-slate-800">{product.name}</span>
        <span className="block text-[11px] text-slate-500">
          {Math.round(product.score * 100)}% match · {formatPrice(product.price, product.currency) ?? product.website}
        </span>
      </span>
      {pending ? <LoaderCircle className="size-4 animate-spin text-indigo-600" /> : <Link2 className="size-4 text-indigo-600" />}
    </button>
  );
}

export function UnlinkButton({ reelId, mode }: { reelId: string; mode: DataMode }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending || mode !== "live"}
      onClick={() => startTransition(async () => report(await unlinkProductAction(reelId)))}
    >
      {pending ? <LoaderCircle className="animate-spin" /> : <Unlink />}
      Unlink
    </Button>
  );
}

/** Search the catalogue and link the chosen product. */
export function ProductSearch({ reelId, mode }: { reelId: string; mode: DataMode }) {
  const [query, setQuery] = useState("");
  // Results are kept with the query they answer, so stale answers never show.
  const [found, setFound] = useState<{ q: string; items: ProductMatch[] } | null>(null);
  const [searching, startSearch] = useTransition();
  const latest = useRef("");
  const q = query.trim();
  const results = q.length >= 2 && found?.q === q ? found.items : null;

  useEffect(() => {
    latest.current = q;
    if (q.length < 2 || mode !== "live") return;
    const t = setTimeout(() => {
      startSearch(async () => {
        const items = await searchProductsAction(q);
        if (latest.current === q) setFound({ q, items });
      });
    }, 300);
    return () => clearTimeout(t);
  }, [q, mode]);

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the catalogue…"
          aria-label="Search products to link"
          disabled={mode !== "live"}
          className="block w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        />
        {searching ? <LoaderCircle className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-slate-400" /> : null}
      </div>
      {results !== null ? (
        results.length === 0 ? (
          <p className="text-[11px] text-slate-500">No products match “{q}”.</p>
        ) : (
          <div className="space-y-1.5">
            {results.map((p) => (
              <SuggestionButton key={p.id} reelId={reelId} product={p} mode={mode} />
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
