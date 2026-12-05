import type { ReelValidation } from "@/lib/drive/types";

/** Pure publishing decisions — no I/O, unit tested. */

export type Platform = "instagram" | "facebook";

export type AccountTarget = {
  id: string;
  platform: Platform;
  publishingEnabled: boolean;
  connected: boolean;
};

export type TargetPlan =
  | { kind: "publish"; targets: { accountId: string; platform: Platform }[]; skipped: string[] }
  | { kind: "wait"; reason: string }
  | { kind: "none"; reason: string };

/** Which accounts a Reel/photo should go to, given validation and settings. */
export function planTargets(
  validation: ReelValidation | null,
  accounts: AccountTarget[],
  defaultPlatforms: readonly Platform[],
): TargetPlan {
  if (!validation || validation.status === "pending") {
    return { kind: "wait", reason: "Waiting for Drive to finish processing" };
  }
  // No account to post to on the chosen platforms (e.g. only the Facebook Page
  // is connected while posting is Instagram-only): wait rather than give up, so
  // the file is posted as soon as the account is connected or switched on.
  const usable = accounts.filter(
    (a) => a.connected && a.publishingEnabled && defaultPlatforms.includes(a.platform),
  );
  if (usable.length === 0) {
    return { kind: "wait", reason: "Connect Instagram (and switch on “Post here”) to publish" };
  }

  const targets: { accountId: string; platform: Platform }[] = [];
  const skipped: string[] = [];
  for (const platform of defaultPlatforms) {
    const forPlatform = usable.filter((a) => a.platform === platform);
    if (forPlatform.length === 0) continue;
    if (!validation[platform].ok) {
      skipped.push(`${platform === "instagram" ? "Instagram" : "Facebook"}: ${validation[platform].errors[0] ?? "not eligible"}`);
      continue;
    }
    for (const account of forPlatform) targets.push({ accountId: account.id, platform });
  }
  if (targets.length === 0) {
    return { kind: "none", reason: skipped.join(" · ") || "No enabled account on the selected platforms" };
  }
  return { kind: "publish", targets, skipped };
}

export type PublicationState = {
  platform: Platform;
  status: "draft" | "scheduled" | "publishing" | "published" | "failed" | "cancelled";
  lastError: string | null;
};

export type DerivedReelStatus = {
  status: "awaiting_approval" | "scheduled" | "publishing" | "published" | "failed" | null;
  detail: string | null;
};

const label = (p: Platform) => (p === "instagram" ? "Instagram" : "Facebook");

/** Reel status from its publications (null = leave as is). */
export function deriveReelStatus(pubs: PublicationState[]): DerivedReelStatus {
  const active = pubs.filter((p) => p.status !== "cancelled");
  if (active.length === 0) return { status: null, detail: null };
  if (active.some((p) => p.status === "publishing")) return { status: "publishing", detail: null };
  if (active.some((p) => p.status === "draft")) return { status: "awaiting_approval", detail: null };
  if (active.some((p) => p.status === "scheduled")) return { status: "scheduled", detail: null };

  const failed = active.filter((p) => p.status === "failed");
  const detail = failed.length
    ? failed.map((p) => `${label(p.platform)} failed: ${p.lastError ?? "unknown error"}`).join(" · ").slice(0, 500)
    : null;
  if (active.some((p) => p.status === "published")) return { status: "published", detail };
  return { status: "failed", detail };
}

/**
 * When the next item may go out: posts are spaced at least spacingMinutes
 * apart so a folder full of new files doesn't flood followers.
 */
export function nextSlot(lastSlot: Date | null, spacingMinutes: number, now: Date): Date {
  if (!lastSlot) return now;
  const earliest = lastSlot.getTime() + spacingMinutes * 60_000;
  return new Date(Math.max(now.getTime(), earliest));
}
