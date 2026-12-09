"use client";

import { FolderPlus, LoaderCircle, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createCollection, deleteCollection, type ActionResult } from "@/app/(dashboard)/reels/actions";
import { COLLECTION_DOT } from "@/components/reels/library-colors";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DataMode } from "@/lib/env";
import { COLLECTION_COLORS } from "@/lib/library/tags";
import { cn } from "@/lib/utils";
import type { CollectionSummary } from "@/types/reels";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

/** Collections as filter chips, plus create / delete. */
export function CollectionsBar({ collections, activeId, mode }: { collections: CollectionSummary[]; activeId: string | null; mode: DataMode }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState<CollectionSummary["color"]>("indigo");
  const [pending, startTransition] = useTransition();
  const live = mode === "live";

  const create = () =>
    startTransition(async () => {
      const result = await createCollection(name, color);
      report(result);
      if (result?.ok) {
        setName("");
        setAdding(false);
      }
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-slate-500">Collections</span>
      {collections.length === 0 && !adding ? <span className="text-xs text-slate-400">None yet — group files by campaign, product or theme.</span> : null}
      {collections.map((c) => {
        const active = c.id === activeId;
        return (
          <span
            key={c.id}
            className={cn(
              "group inline-flex items-center rounded-full border text-xs",
              active ? "border-indigo-300 bg-indigo-50 text-indigo-900" : "border-slate-200 bg-white text-slate-700",
            )}
          >
            <Link
              href={active ? "/reels" : `/reels?collection=${c.id}`}
              className="inline-flex items-center gap-1.5 py-1 pr-1 pl-2.5"
              aria-current={active ? "page" : undefined}
            >
              <span className={cn("size-2 rounded-full", COLLECTION_DOT[c.color])} aria-hidden="true" />
              {c.name}
              <span className="text-slate-400 tabular-nums">{c.count}</span>
            </Link>
            {live ? (
              <ConfirmDialog
                trigger={
                  <button type="button" className="mr-1 rounded-full p-1 text-slate-400 opacity-0 group-hover:opacity-100 hover:text-red-600 focus:opacity-100" aria-label={`Delete ${c.name}`}>
                    <Trash2 className="size-3" />
                  </button>
                }
                title={`Delete “${c.name}”?`}
                description="Only the collection is deleted. The files, their tags and any posts are untouched."
                confirmLabel="Delete collection"
                destructive
                onConfirm={() => startTransition(async () => report(await deleteCollection(c.id)))}
              />
            ) : (
              <span className="w-1.5" />
            )}
          </span>
        );
      })}
      {adding ? (
        <form
          className="inline-flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="Collection name"
            aria-label="Collection name"
            className="w-40 rounded-lg border border-slate-300 px-2 py-1 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
          <div className="flex gap-0.5" role="radiogroup" aria-label="Colour">
            {COLLECTION_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={c === color}
                aria-label={c}
                onClick={() => setColor(c)}
                className={cn("size-5 rounded-full p-1", c === color && "ring-2 ring-slate-400")}
              >
                <span className={cn("block size-full rounded-full", COLLECTION_DOT[c])} />
              </button>
            ))}
          </div>
          <Button type="submit" size="sm" disabled={pending || !name.trim()}>
            {pending ? <LoaderCircle className="animate-spin" /> : <Plus />}
            Add
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)} aria-label="Cancel">
            <X />
          </Button>
        </form>
      ) : (
        <Button size="sm" variant="ghost" disabled={!live} onClick={() => setAdding(true)}>
          <FolderPlus />
          New
        </Button>
      )}
    </div>
  );
}
