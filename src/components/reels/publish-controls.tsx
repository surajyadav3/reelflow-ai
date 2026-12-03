"use client";

import { Check, LoaderCircle, Send, X } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  approveReelAction,
  publishNowAction,
  rejectReelAction,
  type ActionResult,
} from "@/app/(dashboard)/reels/actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DataMode } from "@/lib/env";
import type { ReelStatus } from "@/types/domain";

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

const sampleToast = () => toast.info("Sample data — nothing was changed.");

/** Approve / Reject for drafts, "Post now" for scheduled items. */
export function PublishControls({ reelId, status, mode }: { reelId: string; status: ReelStatus; mode: DataMode }) {
  const [pending, startTransition] = useTransition();
  const run = (action: (id: string) => Promise<ActionResult>) =>
    mode === "live" ? startTransition(async () => report(await action(reelId))) : sampleToast();

  if (status === "awaiting_approval") {
    return (
      <div className="mt-2 flex gap-1.5">
        <ConfirmDialog
          trigger={
            <Button size="sm" disabled={pending}>
              {pending ? <LoaderCircle className="animate-spin" /> : <Check />}
              Approve
            </Button>
          }
          title="Post this publicly?"
          description="It will be published to the selected Instagram and Facebook accounts in the next free slot. Published posts are public."
          confirmLabel="Approve & post"
          onConfirm={() => run(approveReelAction)}
        />
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(rejectReelAction)}>
          <X />
          Reject
        </Button>
      </div>
    );
  }
  if (status === "scheduled") {
    return (
      <div className="mt-2 flex gap-1.5">
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(publishNowAction)}>
          {pending ? <LoaderCircle className="animate-spin" /> : <Send />}
          Post now
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(rejectReelAction)}>
          <X />
          Cancel
        </Button>
      </div>
    );
  }
  return null;
}
