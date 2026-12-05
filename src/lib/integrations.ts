import "server-only";
import type { IntegrationId } from "@/types/domain";

/**
 * Server-side view of which integrations have their credentials configured.
 * Only reports presence — never returns secret values to the caller.
 */

export type IntegrationDefinition = {
  id: IntegrationId;
  name: string;
  description: string;
  /** All of these must be set for the integration to count as configured. */
  requiredEnv: string[];
  /** Phase in which the integration is implemented. */
  phase: number;
};

export const INTEGRATIONS: IntegrationDefinition[] = [
  {
    id: "supabase",
    name: "Supabase",
    description: "Database, admin sign-in and scheduled jobs (pg_cron).",
    requiredEnv: [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_SECRET_KEY",
      "ADMIN_EMAILS",
    ],
    phase: 2,
  },
  {
    id: "cron",
    name: "Job runner",
    description:
      "Shared secret that lets Supabase pg_cron trigger the job runner every minute.",
    requiredEnv: ["CRON_SECRET"],
    phase: 2,
  },
  {
    id: "google_drive",
    name: "Google Drive",
    description: "Watches a Drive folder for new videos and photos. Files are streamed, never stored.",
    requiredEnv: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "TOKEN_ENCRYPTION_KEY"],
    phase: 3,
  },
  {
    id: "meta",
    name: "Meta (Instagram + Facebook)",
    description: "Official Graph API publishing: Instagram Reels & photos, Facebook Page Reels & photos.",
    requiredEnv: ["META_APP_ID", "META_APP_SECRET", "TOKEN_ENCRYPTION_KEY"],
    phase: 4,
  },
  {
    id: "ai",
    name: "AI provider",
    description: "Captions that watch each video (Gemini free tier). Product identification follows in Phase 6.",
    requiredEnv: [],
    phase: 4,
  },
];

export type IntegrationStatus = IntegrationDefinition & {
  configured: boolean;
  missingEnv: string[];
};

function isSet(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

/** AI is configured when the selected provider has its key. */
function aiRequiredEnv(): string[] {
  const provider = (process.env.AI_PROVIDER ?? "gemini").toLowerCase();
  return provider === "openai" ? ["OPENAI_API_KEY"] : ["GEMINI_API_KEY"];
}

export function getIntegrationStatuses(): IntegrationStatus[] {
  return INTEGRATIONS.map((integration) => {
    const required =
      integration.id === "ai" ? aiRequiredEnv() : integration.requiredEnv;
    const missingEnv = required.filter((name) => !isSet(name));
    return {
      ...integration,
      requiredEnv: required,
      configured: missingEnv.length === 0,
      missingEnv,
    };
  });
}

export function getIntegrationStatus(id: IntegrationId): IntegrationStatus {
  const status = getIntegrationStatuses().find((s) => s.id === id);
  if (!status) throw new Error(`Unknown integration: ${id}`);
  return status;
}
