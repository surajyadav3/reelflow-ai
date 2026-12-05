"use client";

import { Check, CircleCheck, Film, PenLine, ScanSearch, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { PublishControls } from "@/components/reels/publish-controls";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DataMode } from "@/lib/env";
import { formatPercent } from "@/lib/utils";
import { PLATFORM_LABELS } from "@/types/domain";
import type { ApprovalItem } from "@/types/overview";

function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function sampleOnlyToast(action: string) {
  toast.info(`Sample data — nothing was ${action}.`, {
    description: "Connect Supabase to approve and publish for real.",
  });
}

type ApprovalQueueProps = {
  items: ApprovalItem[];
  mode: DataMode;
  confidenceThreshold: number;
};

export function ApprovalQueue({ items, mode, confidenceThreshold }: ApprovalQueueProps) {
  const preview = mode === "preview";

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Awaiting approval</CardTitle>
          <CardDescription>Every Reel is reviewed before it is published</CardDescription>
        </div>
        {items.length > 0 ? <Badge tone="warning">{items.length} pending</Badge> : null}
      </CardHeader>
      <CardContent className="px-0 pb-2">
        {items.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title="Nothing to review"
            description="Reels appear here once a product is matched and captions are generated."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => {
              const manual = item.confidence === null;
              const lowConfidence = !manual && item.confidence! < confidenceThreshold;
              const meta = [
                item.fileName,
                item.durationSeconds !== null ? formatDuration(item.durationSeconds) : null,
                item.website,
              ].filter(Boolean);

              return (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex h-12 w-9 shrink-0 items-center justify-center rounded-md bg-gradient-to-b from-slate-800 to-slate-950 text-slate-400">
                      <Film className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{item.productName}</p>
                      <p className="truncate text-xs text-slate-500">{meta.join(" · ")}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {manual ? (
                          <Badge tone="neutral">
                            <PenLine />
                            Entered manually
                          </Badge>
                        ) : lowConfidence ? (
                          <Badge tone="warning" title="Below the confidence threshold">
                            <TriangleAlert />
                            Confirm product · {formatPercent(item.confidence!)}
                          </Badge>
                        ) : (
                          <Badge tone="success">
                            <Check />
                            Match {formatPercent(item.confidence!)}
                          </Badge>
                        )}
                        {item.platforms.includes("instagram") ? (
                          <Badge tone="neutral" title="Instagram">
                            <InstagramIcon />
                            IG
                          </Badge>
                        ) : null}
                        {item.platforms.includes("facebook") ? (
                          <Badge tone="neutral" title="Facebook">
                            <FacebookIcon />
                            FB
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {preview ? (
                    <div className="flex shrink-0 gap-2 sm:ml-auto">
                      <ConfirmDialog
                        trigger={
                          <Button variant="ghost" size="sm" aria-label={`Reject ${item.productName}`}>
                            <X />
                            Reject
                          </Button>
                        }
                        title="Reject this Reel?"
                        description={`“${item.productName}” will be moved out of the approval queue. You can restore it from the Reels Library.`}
                        confirmLabel="Reject"
                        destructive
                        onConfirm={() => sampleOnlyToast("rejected")}
                      />
                      {lowConfidence ? (
                        <Button asChild variant="secondary" size="sm">
                          <Link href="/product-matching">
                            <ScanSearch />
                            Confirm product
                          </Link>
                        </Button>
                      ) : (
                        <ConfirmDialog
                          trigger={
                            <Button size="sm">
                              <Check />
                              Approve
                            </Button>
                          }
                          title="Approve and publish?"
                          description={`“${item.productName}” will be published to ${item.platforms
                            .map((p) => PLATFORM_LABELS[p])
                            .join(" and ")}.`}
                          confirmLabel="Approve & publish"
                          onConfirm={() => sampleOnlyToast("published")}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="shrink-0 sm:ml-auto [&>div]:mt-0">
                      <PublishControls reelId={item.id} status="awaiting_approval" mode={mode} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
