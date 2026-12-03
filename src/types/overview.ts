import type { DataMode } from "@/lib/env";
import type { Platform, ReelStatus } from "@/types/domain";

export type OverviewKpis = {
  totalVideos: number;
  awaitingProcessing: number;
  productsIdentified: number;
  awaitingApproval: number;
  scheduled: number;
  publishedInstagram: number;
  publishedFacebook: number;
  failedPosts: number;
};

/** Counts within the last 7 days, shown under the matching KPI. */
export type KpiRecent = Partial<Record<keyof OverviewKpis, number>>;

export type PipelineStage = { status: ReelStatus; count: number };

export type DailyPublishing = { day: string; instagram: number; facebook: number };

export type ActivityLevel = "info" | "success" | "warning" | "error";

export type ActivityItem = {
  id: string;
  level: ActivityLevel;
  /** Dotted event name, e.g. publish.failed — drives the icon. */
  event: string;
  title: string;
  detail?: string;
  /** Pre-formatted relative time ("4 min ago"). */
  when: string;
  /** ISO timestamp for <time dateTime>, when known. */
  at?: string;
};

export type ApprovalItem = {
  id: string;
  fileName: string;
  productName: string;
  website: string | null;
  /** null when the product was entered manually. */
  confidence: number | null;
  platforms: Platform[];
  captionPreview: string | null;
  durationSeconds: number | null;
};

export type OverviewData = {
  mode: DataMode;
  kpis: OverviewKpis;
  recent: KpiRecent;
  pipeline: PipelineStage[];
  publishing: DailyPublishing[];
  activity: ActivityItem[];
  approvals: ApprovalItem[];
  confidenceThreshold: number;
};
