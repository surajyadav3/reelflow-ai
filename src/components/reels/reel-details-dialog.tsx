"use client";

import { LoaderCircle, Tags } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateReelDetails } from "@/app/(dashboard)/reels/actions";
import { COLLECTION_DOT } from "@/components/reels/library-colors";
import { Button, buttonVariants } from "@/components/ui/button";
import type { DataMode } from "@/lib/env";
import { cn } from "@/lib/utils";
import type { CollectionSummary } from "@/types/reels";

const field =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

/** Edit a file's tags, notes and collections. Organising only — nothing here is posted. */
export function ReelDetailsDialog({
  reelId,
  fileName,
  tags,
  notes,
  collectionIds,
  collections,
  allTags,
  mode,
}: {
  reelId: string;
  fileName: string;
  tags: string[];
  notes: string | null;
  collectionIds: string[];
  collections: CollectionSummary[];
  allTags: string[];
  mode: DataMode;
}) {
  const [open, setOpen] = useState(false);
  const [tagText, setTagText] = useState(tags.join(", "));
  const [noteText, setNoteText] = useState(notes ?? "");
  const [selected, setSelected] = useState<string[]>(collectionIds);
  const [pending, startTransition] = useTransition();
  const typed = new Set(tagText.split(",").map((t) => t.trim().toLowerCase()));
  const suggestions = allTags.filter((t) => !typed.has(t)).slice(0, 12);

  const reset = (next: boolean) => {
    if (next) {
      setTagText(tags.join(", "));
      setNoteText(notes ?? "");
      setSelected(collectionIds);
    }
    setOpen(next);
  };

  const save = () =>
    mode === "live"
      ? startTransition(async () => {
          const result = await updateReelDetails(reelId, { tags: tagText, notes: noteText, collectionIds: selected });
          if (result?.ok) {
            toast.success(result.message);
            setOpen(false);
          } else toast.error(result?.message ?? "Could not save.");
        })
      : toast.info("Sample data — nothing was changed.");

  return (
    <Dialog.Root open={open} onOpenChange={reset}>
      <Dialog.Trigger asChild>
        <button type="button" className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600">
          <Tags className="size-3" />
          {tags.length || notes || collectionIds.length ? "Edit tags & notes" : "Add tags & notes"}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-[2px]" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl focus:outline-none">
          <Dialog.Title className="text-base font-semibold text-slate-900">Tags & notes</Dialog.Title>
          <Dialog.Description className="mt-1 truncate text-sm text-slate-500" title={fileName}>
            {fileName} — for organising only; nothing here is posted.
          </Dialog.Description>
          <form
            className="mt-5 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor={`tags-${reelId}`} className="text-sm font-medium text-slate-800">
                Tags
              </label>
              <input
                id={`tags-${reelId}`}
                value={tagText}
                onChange={(e) => setTagText(e.target.value)}
                placeholder="summer-sale, red-sneakers, ugc"
                className={field}
              />
              <p className="text-xs text-slate-500">Separate with commas. Up to 20.</p>
              {suggestions.length ? (
                <div className="flex flex-wrap gap-1">
                  {suggestions.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTagText((v) => (v.trim() ? `${v.trim().replace(/,$/, "")}, ${t}` : t))}
                      className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      +{t}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-slate-800">Collections</legend>
              {collections.length === 0 ? (
                <p className="text-xs text-slate-500">Create a collection above the list first.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {collections.map((c) => {
                    const on = selected.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs",
                          on ? "border-indigo-300 bg-indigo-50 text-indigo-900" : "border-slate-200 text-slate-700",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() => setSelected((s) => (on ? s.filter((id) => id !== c.id) : [...s, c.id]))}
                        />
                        <span className={cn("size-2 rounded-full", COLLECTION_DOT[c.color])} aria-hidden="true" />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <div className="space-y-1.5">
              <label htmlFor={`notes-${reelId}`} className="text-sm font-medium text-slate-800">
                Notes
              </label>
              <textarea
                id={`notes-${reelId}`}
                rows={4}
                maxLength={2000}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="e.g. Shot at the Bandra pop-up. Re-use the first 3 s as a teaser."
                className={field}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Dialog.Close className={buttonVariants({ variant: "secondary" })}>Cancel</Dialog.Close>
              <Button type="submit" disabled={pending}>
                {pending ? <LoaderCircle className="animate-spin" /> : null}
                Save
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
