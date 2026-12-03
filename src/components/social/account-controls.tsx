"use client";

import { LoaderCircle, RotateCcw, Unplug } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  disconnectMeta,
  retryPublicationAction,
  setAccountPublishing,
  type ActionResult,
} from "@/app/(dashboard)/social-actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function PostHereSwitch({ accountId, enabled, disabled }: { accountId: string; enabled: boolean; disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <label className={cn("inline-flex items-center gap-2 text-xs text-slate-600", disabled && "opacity-50")}>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Post here"
        disabled={disabled || pending}
        onClick={() => startTransition(async () => report(await setAccountPublishing(accountId, !enabled)))}
        className={cn(
          "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500/40 focus-visible:outline-none",
          enabled ? "bg-indigo-600" : "bg-slate-300",
        )}
      >
        <span
          className={cn(
            "inline-block size-4 rounded-full bg-white shadow transition-transform",
            enabled ? "translate-x-4.5" : "translate-x-0.5",
          )}
        />
      </button>
      {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : "Post here"}
    </label>
  );
}

export function DisconnectMetaButton() {
  const [pending, startTransition] = useTransition();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" disabled={pending}>
          <Unplug />
          Disconnect
        </Button>
      }
      title="Disconnect Instagram & Facebook?"
      description="ReelFlow deletes its Meta tokens and cancels posts that haven't gone out yet. Posts already published stay on Instagram and Facebook. To remove the app's access entirely, also remove it in Facebook → Settings → Business integrations."
      confirmLabel="Disconnect"
      destructive
      onConfirm={() => startTransition(async () => report(await disconnectMeta()))}
    />
  );
}

export function RetryButton({ publicationId }: { publicationId: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(async () => report(await retryPublicationAction(publicationId)))}
    >
      {pending ? <LoaderCircle className="animate-spin" /> : <RotateCcw />}
      Retry
    </Button>
  );
}
