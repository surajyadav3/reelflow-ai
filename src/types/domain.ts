/**
 * Core domain vocabulary shared by UI, API routes and (from Phase 2) the
 * database enums. Keep these in sync with supabase/migrations.
 */

export const REEL_STATUSES = [
  "uploaded",
  "processing",
  "product_identified",
  "content_generated",
  "awaiting_approval",
  "scheduled",
  "publishing",
  "published",
  "failed",
  "rejected",
] as const;

export type ReelStatus = (typeof REEL_STATUSES)[number];

export const REEL_STATUS_LABELS: Record<ReelStatus, string> = {
  uploaded: "Uploaded",
  processing: "Processing",
  product_identified: "Product identified",
  content_generated: "Content generated",
  awaiting_approval: "Awaiting approval",
  scheduled: "Scheduled",
  publishing: "Publishing",
  published: "Published",
  failed: "Failed",
  rejected: "Rejected",
};

export const PLATFORMS = ["instagram", "facebook"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABELS: Record<Platform, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
};

/** One publication = one Reel going to one account on one platform. */
export const PUBLICATION_STATUSES = [
  "draft",
  "scheduled",
  "publishing",
  "published",
  "failed",
  "cancelled",
] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export type IntegrationId =
  | "supabase"
  | "google_drive"
  | "ai"
  | "meta"
  | "cron";
