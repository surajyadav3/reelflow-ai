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
    description: "Every Reel detected in your Google Drive folder and its pipeline status.",
    phase: 3,
    integrations: ["supabase", "google_drive"],
    features: [
      "Auto-detect new videos in the watched Drive folder (deduplicated by Drive file ID)",
      "Validate format, duration and aspect ratio from Drive metadata — no download",
      "Preview each Reel straight from Drive; nothing is copied to storage",
      "Track status: Uploaded → Processing → … → Published / Failed",
    ],
  },
  websites: {
    href: "/websites",
    title: "Product Websites",
    icon: Globe,
    description: "The only websites ReelFlow is allowed to search for products.",
    phase: 5,
    integrations: ["supabase"],
    features: [
      "Add, edit, enable or disable product websites",
      "Adapters: Shopify, WooCommerce Store API, JSON-LD, sitemap, custom CSS selectors",
      "Respects robots.txt with per-domain rate limiting",
      "Test accessibility and view the last successful extraction",
    ],
  },
  matching: {
    href: "/product-matching",
    title: "Product Matching",
    icon: ScanSearch,
    description: "Identify the product in each Reel and link it to a real product page.",
    phase: 6,
    integrations: ["supabase", "ai"],
    features: [
      "Filename hint first (e.g. wireless-earbuds-x.mp4) — zero AI cost",
      "AI video identification when the filename is unclear",
      "Search only your configured websites; never invents URLs or prices",
      "Low-confidence matches require manual confirmation",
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
    description: "Calendar of scheduled Reels across both platforms.",
    phase: 7,
    integrations: ["supabase", "cron", "meta"],
    features: [
      "Pick date, time and platforms (Instagram, Facebook or both)",
      "Edit or cancel scheduled posts",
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
    description: "Performance of published Reels from official Meta insights.",
    phase: 8,
    integrations: ["supabase", "meta"],
    features: [
      "Views, reach, likes, comments, shares and saves where supported",
      "Instagram, Facebook and combined views",
      "Top-performing Reels and history",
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
