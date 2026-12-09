import {
  BarChart3,
  CalendarClock,
  Film,
  Globe,
  LayoutDashboard,
  ScanSearch,
  Settings,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import type { IntegrationId } from "@/types/domain";

type IconComponent = LucideIcon | ComponentType<SVGProps<SVGSVGElement>>;

export type ModuleDefinition = {
  href: string;
  title: string;
  icon: IconComponent;
  /** One-line purpose, shown in page headers. */
  description: string;
  /** Phase in which the module becomes functional (Overview = 1). */
  phase: number;
  /** Integrations the module depends on. */
  integrations: IntegrationId[];
  /** What the finished module will do — shown on placeholder pages. */
  features: string[];
};

export type NavSection = { label: string; items: ModuleDefinition[] };

export const MODULES = {
  overview: {
    href: "/dashboard",
    title: "Overview",
    icon: LayoutDashboard,
    description: "Pipeline health, approvals and publishing at a glance.",
    phase: 1,
    integrations: [],
    features: [],
  },
  reels: {
    href: "/reels",
    title: "Reels Library",
    icon: Film,
    description: "Every file from your Drive folder: status, tags, notes and collections.",
    phase: 3,
    integrations: ["supabase", "google_drive"],
    features: [
      "Auto-detect new videos in the watched Drive folder (deduplicated by Drive file ID)",
      "Validate format, duration and aspect ratio from Drive metadata — no download",
      "Preview each Reel straight from Drive; nothing is copied to storage",
      "Track status: Uploaded → Processing → … → Published / Failed",
      "Tags, notes and collections; filter by tag, collection, status or type",
    ],
  },
  websites: {
    href: "/websites",
    title: "Product Websites",
    icon: Globe,
    description: "Your stores. ReelFlow reads their public product lists — never invents products.",
    phase: 5,
    integrations: ["supabase", "cron"],
    features: [
      "Add, pause or remove stores",
      "Shopify (/products.json) and WooCommerce Store API — no store login or API key",
      "Respects robots.txt, paced page by page; refreshed daily",
      "Products the store removes are kept (so links survive) and flagged",
    ],
  },
  matching: {
    href: "/product-matching",
    title: "Product Matching",
    icon: ScanSearch,
    description: "Link each file to a real product, so captions can name it and Facebook posts link to it.",
    phase: 5,
    integrations: ["supabase"],
    features: [
      "Filename hint first (e.g. wireless-earbuds-x.mp4) — zero AI cost",
      "Clear matches link automatically before captions are written",
      "Search only your configured websites; never invents URLs or prices",
      "Low-confidence matches are only suggested; you confirm them",
    ],
  },
  studio: {
    href: "/content-studio",
    title: "AI Content Studio",
    icon: WandSparkles,
    description: "Captions, hooks, CTAs and hashtags for each platform.",
    phase: 6,
    integrations: ["supabase", "ai"],
    features: [
      "Separate Instagram and Facebook captions with hook and CTA",
      "Niche hashtags — add, remove, regenerate",
      "Tone presets and multiple caption versions",
      "No fake urgency or unsupported claims; real product URL only",
    ],
  },
  scheduler: {
    href: "/scheduler",
    title: "Publishing Scheduler",
    icon: CalendarClock,
    description: "Month calendar of scheduled and published posts. Drag to reschedule.",
    phase: 5,
    integrations: ["supabase", "cron", "meta"],
    features: [
      "Drag a post to another day, or change its time, post now or cancel",
      "Schedule posts waiting for approval at a chosen time",
      "Persistent jobs in Postgres — no in-memory timers",
      "Per-platform retries with backoff",
    ],
  },
  instagram: {
    href: "/instagram",
    title: "Instagram Accounts",
    icon: InstagramIcon,
    description: "Connected Instagram professional accounts.",
    phase: 4,
    integrations: ["supabase", "meta"],
    features: [
      "Connect via the official Meta login flow",
      "Permission and token-expiry checks",
      "Daily API publishing quota per account",
      "Reels streamed from Drive directly to Instagram",
    ],
  },
  facebook: {
    href: "/facebook",
    title: "Facebook Pages",
    icon: FacebookIcon,
    description: "Connected Facebook Pages for Reels publishing.",
    phase: 4,
    integrations: ["supabase", "meta"],
    features: [
      "Select which Pages ReelFlow can publish to",
      "Long-lived Page tokens stored encrypted on the server",
      "Reels streamed from Drive directly to Facebook",
      "Independent from Instagram — retry only what failed",
    ],
  },
  analytics: {
    href: "/analytics",
    title: "Analytics",
    icon: BarChart3,
    description: "How published posts perform, from Instagram and Facebook insights.",
    phase: 5,
    integrations: ["supabase", "meta"],
    features: [
      "Views, reach, likes, comments, shares and saves where supported",
      "Instagram, Facebook and combined views; 7, 30 or 90 days",
      "Sort by views, reach, likes or engagement; refreshed every 12 hours",
      "Unavailable metrics shown as “—”, never as zero",
    ],
  },
  settings: {
    href: "/settings",
    title: "Settings",
    icon: Settings,
    description: "Integrations, credentials status and automation preferences.",
    phase: 1,
    integrations: [],
    features: [],
  },
} satisfies Record<string, ModuleDefinition>;

export type ModuleKey = keyof typeof MODULES;

export const NAV_SECTIONS: NavSection[] = [
  { label: "Workspace", items: [MODULES.overview, MODULES.reels] },
  {
    label: "Products & content",
    items: [MODULES.websites, MODULES.matching, MODULES.studio],
  },
  {
    label: "Publishing",
    items: [MODULES.scheduler, MODULES.instagram, MODULES.facebook],
  },
  { label: "Insights", items: [MODULES.analytics, MODULES.settings] },
];
