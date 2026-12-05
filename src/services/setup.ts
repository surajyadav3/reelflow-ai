import "server-only";
import { requireAdmin } from "@/lib/auth";
import { getGeminiConfig, getGoogleOAuthConfig, getMetaConfig, getTokenEncryptionKey, isPublicAppUrl } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

export type SetupStep = {
  id: string;
  title: string;
  done: boolean;
  /** What to do next (shown while not done). */
  hint: string;
  action?: { label: string; href: string };
};

/**
 * "Connect everything" checklist for the Overview. Only reports presence and
 * connection state — never secret values.
 */
export async function getSetupSteps(): Promise<SetupStep[]> {
  await requireAdmin();
  const supabase = createAdminClient();
  const [drive, accounts, tick] = await Promise.all([
    supabase.from("integration_connections").select("connection_status, settings").eq("provider", "google_drive").maybeSingle(),
    supabase.from("social_accounts").select("platform, connection_status"),
    supabase.from("app_settings").select("last_tick_at, default_platforms").single(),
  ]);
  const googleReady = !!getGoogleOAuthConfig() && !!getTokenEncryptionKey();
  const metaReady = !!getMetaConfig() && !!getTokenEncryptionKey();
  const driveConnected = drive.data?.connection_status === "connected";
  const folder = (drive.data?.settings as { folder_id?: string } | null)?.folder_id;
  const connected = (accounts.data ?? []).filter((a) => a.connection_status === "connected");
  const ig = connected.some((a) => a.platform === "instagram");
  const fb = connected.some((a) => a.platform === "facebook");
  // Only the platforms ReelFlow posts to need connecting (Instagram-only by default for now).
  const wantFb = (tick.data?.default_platforms ?? ["instagram"]).includes("facebook");
  const lastTick = tick.data?.last_tick_at ? new Date(tick.data.last_tick_at).getTime() : 0;

  return [
    {
      id: "google_app",
      title: "Google app keys",
      done: googleReady,
      hint: "Create a Google OAuth client and add GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (README → Google Drive setup).",
    },
    {
      id: "drive",
      title: "Connect Google Drive and choose the folder",
      done: driveConnected && !!folder,
      hint: driveConnected ? "Paste the link of the folder you'll drop videos and photos into." : "Sign in with the Google account that owns the folder.",
      action: googleReady ? { label: driveConnected ? "Choose folder" : "Connect Google Drive", href: driveConnected ? "/reels" : "/api/integrations/google/connect" } : undefined,
    },
    {
      id: "meta_app",
      title: "Meta app keys",
      done: metaReady,
      hint: "Create a Meta (Business) app and add META_APP_ID / META_APP_SECRET (README → Meta setup).",
    },
    {
      id: "meta",
      title: wantFb ? "Connect Instagram & Facebook" : "Connect Instagram",
      done: wantFb ? ig && fb : ig,
      hint: wantFb
        ? ig || fb
          ? `Connected ${ig ? "Instagram" : "Facebook"} only — reconnect and select both your Page and its Instagram account.`
          : "One Facebook login connects your Page and its linked Instagram account."
        : ig
          ? "Instagram is connected. Posts go to Instagram only; nothing is posted to Facebook."
          : "Log in with Facebook and select the Page your Instagram professional account is linked to, and the Instagram account itself. Nothing is posted to Facebook.",
      action: metaReady ? { label: ig ? "Reconnect" : "Connect Instagram", href: "/api/integrations/meta/connect" } : undefined,
    },
    {
      id: "ai",
      title: "AI captions (free Gemini key)",
      done: !!getGeminiConfig(),
      hint: "Get a free key at aistudio.google.com and add GEMINI_API_KEY. Without it, captions use your template.",
    },
    {
      id: "deploy",
      title: "Deploy (public HTTPS address)",
      done: isPublicAppUrl(),
      hint: "Meta downloads each file from the app, so posting only works on the deployed site (README → Deploy to Vercel).",
    },
    {
      id: "scheduler",
      title: "Scheduler running",
      done: Date.now() - lastTick < 3 * 60_000,
      hint: "Set the two Vault secrets after deploying (README → Deploy step 6). Locally: npm run jobs:dev.",
    },
  ];
}
