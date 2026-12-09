"use client";

import { LoaderCircle, Pause, Play, Plus, RefreshCw, ScanSearch, Trash2 } from "lucide-react";
import { useActionState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import {
  addWebsite,
  deleteWebsite,
  redetectWebsite,
  setWebsiteActive,
  syncWebsiteNow,
  type ActionResult,
} from "@/app/(dashboard)/websites/actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DataMode } from "@/lib/env";

export const fieldClass =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function AddWebsiteForm({ mode }: { mode: DataMode }) {
  const [result, formAction, pending] = useActionState<ActionResult, FormData>(addWebsite, null);
  useEffect(() => report(result), [result]);

  if (mode !== "live") {
    return <p className="text-sm text-slate-500">Connect Supabase to add stores (preview mode).</p>;
  }

  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
      <div className="space-y-1.5">
        <label htmlFor="url" className="text-xs font-medium text-slate-700">
          Store address
        </label>
        <input id="url" name="url" required placeholder="yourshop.com" className={fieldClass} autoComplete="url" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="name" className="text-xs font-medium text-slate-700">
          Name <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <input id="name" name="name" maxLength={120} placeholder="My shop" className={fieldClass} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <label htmlFor="method" className="text-xs font-medium text-slate-700">
            Type
          </label>
          <select id="method" name="method" defaultValue="auto" className={fieldClass}>
            <option value="auto">Detect</option>
            <option value="shopify">Shopify</option>
            <option value="woocommerce">WooCommerce</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="currency" className="text-xs font-medium text-slate-700" title="Shopify's public feed doesn't include the currency">
            Currency
          </label>
          <input id="currency" name="currency" maxLength={3} placeholder="INR" className={`${fieldClass} uppercase`} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" /> : <Plus />}
        Add store
      </Button>
    </form>
  );
}

export function WebsiteActions({ id, name, isActive, syncing }: { id: string; name: string; isActive: boolean; syncing: boolean }) {
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionResult>) => startTransition(async () => report(await action()));

  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Button size="sm" variant="secondary" disabled={pending || syncing || !isActive} onClick={() => run(() => syncWebsiteNow(id))}>
        {pending || syncing ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
        {syncing ? "Syncing…" : "Sync now"}
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setWebsiteActive(id, !isActive))} title={isActive ? "Pause" : "Enable"}>
        {isActive ? <Pause /> : <Play />}
        <span className="sr-only">{isActive ? "Pause" : "Enable"}</span>
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => redetectWebsite(id))} title="Detect the store type again">
        <ScanSearch />
        <span className="sr-only">Detect again</span>
      </Button>
      <ConfirmDialog
        trigger={
          <Button size="sm" variant="ghost" disabled={pending} title="Remove">
            <Trash2 />
            <span className="sr-only">Remove</span>
          </Button>
        }
        title={`Remove ${name}?`}
        description="Its products are deleted from ReelFlow and unlinked from your files. Nothing changes on the store itself."
        confirmLabel="Remove store"
        destructive
        onConfirm={() => run(() => deleteWebsite(id))}
      />
    </div>
  );
}
