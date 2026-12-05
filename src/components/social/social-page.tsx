import {
  CircleCheck,
  Clock,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  PlugZap,
  Send,
  TriangleAlert,
  Video,
} from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";
import { DisconnectMetaButton, PostHereSwitch, RetryButton } from "@/components/social/account-controls";
import { FacebookIcon, InstagramIcon } from "@/components/shared/brand-icons";
import { PageHeader } from "@/components/shared/page-header";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/time";
import { cn } from "@/lib/utils";
import { getSocialPageData, type PublicationView, type SocialAccountView } from "@/services/social";

type Platform = "instagram" | "facebook";

const COPY = {
  instagram: {
    title: "Instagram Accounts",
    description: "Instagram professional accounts linked to your Facebook Pages. Videos post as Reels; JPEG photos as feed posts.",
    noun: "Instagram account",
    empty: "No Instagram professional account found. Link your Instagram account to a Facebook Page (Instagram → Settings → Accounts Center), then reconnect.",
    Icon: InstagramIcon,
  },
  facebook: {
    title: "Facebook Pages",
    description: "Facebook Pages you manage. Videos post as Page Reels; photos as Page photo posts.",
    noun: "Facebook Page",
    empty: "No Facebook Page found. You need a Page you manage (not a personal profile).",
    Icon: FacebookIcon,
  },
} as const;

/** Outcome of the Facebook Login round trip (?meta=…). */
const NOTICES: Record<string, { tone: "success" | "warning" | "error"; text: string }> = {
  connected: { tone: "success", text: "Connected. New files in the Drive folder are posted to the platforms chosen in Settings → Publishing (Instagram only for now)." },
  denied: { tone: "warning", text: "Facebook login was cancelled. Nothing was connected." },
  expired: { tone: "warning", text: "That login took too long or was already used. Please connect again." },
  not_configured: { tone: "error", text: "The Meta app isn't configured yet — add META_APP_ID and META_APP_SECRET (README → Meta setup)." },
  no_pages: { tone: "error", text: "No Facebook Page was shared. Connect again and select your Page (and its Instagram account) when Facebook asks." },
  no_instagram: { tone: "warning", text: "Facebook Pages connected, but none has a linked Instagram professional account." },
  permissions_missing: { tone: "warning", text: "Some permissions were declined, so posting won't work. Connect again and allow everything requested." },
  error: { tone: "error", text: "Connecting to Meta failed. Check the server log and try again." },
};

const PUB_STATUS: Record<PublicationView["status"], { label: string; tone: BadgeTone }> = {
  draft: { label: "Awaiting approval", tone: "accent" },
  scheduled: { label: "Scheduled", tone: "info" },
  publishing: { label: "Posting", tone: "info" },
  published: { label: "Published", tone: "success" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

async function Notice({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { meta } = await searchParams;
  const notice = typeof meta === "string" ? NOTICES[meta] : undefined;
  if (!notice) return null;
  const Icon = notice.tone === "success" ? CircleCheck : notice.tone === "warning" ? Info : TriangleAlert;
  return (
    <p
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm",
        notice.tone === "success" && "border-emerald-200 bg-emerald-50 text-emerald-800",
        notice.tone === "warning" && "border-amber-200 bg-amber-50 text-amber-900",
        notice.tone === "error" && "border-red-200 bg-red-50 text-red-700",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      {notice.text}
    </p>
  );
}

function AccountRow({ account, platform, now }: { account: SocialAccountView; platform: Platform; now: number }) {
  const healthy = account.status === "connected";
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        {account.pictureUrl ? (
          // Meta CDN avatar; not proxied (public, short-lived URL from the Graph API).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={account.pictureUrl} alt="" className="size-9 rounded-full bg-slate-100 object-cover" referrerPolicy="no-referrer" />
        ) : (
          <span className="size-9 rounded-full bg-slate-100" />
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">
            {platform === "instagram" && account.username ? `@${account.username}` : account.name}
          </p>
          <p className="truncate text-xs text-slate-500">
            {platform === "instagram"
              ? `via Page ${account.linkedPageName ?? "—"}`
              : `Connected ${formatRelative(account.connectedAt, now)}`}
          </p>
          {account.lastError ? <p className="mt-0.5 text-xs text-red-600">{account.lastError}</p> : null}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {healthy ? (
          <Badge tone="success">
            <CircleCheck />
            Connected
          </Badge>
        ) : (
          <Badge tone="danger">
            <TriangleAlert />
            {account.status === "revoked" ? "Disconnected" : "Needs reconnect"}
          </Badge>
        )}
        <PostHereSwitch accountId={account.id} enabled={account.publishingEnabled} disabled={!healthy} />
      </div>
    </li>
  );
}

function PublicationRow({ pub, now }: { pub: PublicationView; now: number }) {
  const status = PUB_STATUS[pub.status];
  const when =
    pub.status === "published" && pub.publishedAt
      ? `Published ${formatRelative(pub.publishedAt, now)}`
      : pub.status === "scheduled" && pub.scheduledAt
        ? new Date(pub.scheduledAt).getTime() > now
          ? `Scheduled ${new Date(pub.scheduledAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
          : "Due now"
        : `Updated ${formatRelative(pub.updatedAt, now)}`;
  const KindIcon = pub.mediaKind === "image" ? ImageIcon : Video;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <KindIcon className="mt-0.5 size-4 shrink-0 text-slate-400" />
        <div className="min-w-0">
          <p className="truncate text-sm text-slate-800">{pub.fileName}</p>
          <p className="text-xs text-slate-500">
            {pub.accountName} · {when}
          </p>
          {pub.lastError && pub.status !== "published" ? (
            <p className="mt-0.5 max-w-xl text-xs text-red-600">{pub.lastError}</p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {pub.status === "publishing" ? <LoaderCircle className="size-4 animate-spin text-blue-600" /> : null}
        <Badge tone={status.tone}>{status.label}</Badge>
        {pub.permalink ? (
          <Button asChild variant="ghost" size="sm">
            <a href={pub.permalink} target="_blank" rel="noreferrer">
              <ExternalLink />
              View
            </a>
          </Button>
        ) : null}
        {pub.status === "failed" ? <RetryButton publicationId={pub.id} /> : null}
      </div>
    </li>
  );
}

async function Content({ platform }: { platform: Platform }) {
  await connection();
  const data = await getSocialPageData(platform);
  const copy = COPY[platform];
  const connectHref = `/api/integrations/meta/connect?from=${platform}`;
  const hasAccounts = data.accounts.length > 0;

  return (
    <div className="flex flex-col gap-6">
      {!data.publicUrl && data.mode === "live" ? (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
          <Globe className="mt-0.5 size-4 shrink-0" />
          <span>
            Meta downloads each video or photo from this app, so posting only works on the deployed (public HTTPS) site.
            Connecting accounts works here; posts from this local copy will fail with a clear message.
          </span>
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200">
              <copy.Icon className="size-5" />
            </span>
            <div>
              <CardTitle>Connected {copy.noun}s</CardTitle>
              <CardDescription>
                One Facebook login connects your Pages and the Instagram accounts linked to them. Tokens are encrypted and never sent to the browser.
              </CardDescription>
            </div>
          </div>
          {data.configured && data.mode === "live" ? (
            <div className="flex items-center gap-2">
              {hasAccounts ? <DisconnectMetaButton /> : null}
              <Button asChild size="sm" variant={hasAccounts ? "secondary" : "primary"}>
                <a href={connectHref}>
                  <FacebookIcon className="size-4" />
                  {hasAccounts ? "Reconnect" : "Connect with Facebook"}
                </a>
              </Button>
            </div>
          ) : (
            <Badge tone="warning">
              <PlugZap />
              Awaiting configuration
            </Badge>
          )}
        </CardHeader>
        <CardContent className={hasAccounts ? "px-0 pb-0" : undefined}>
          {data.mode === "preview" ? (
            <p className="text-sm text-slate-600">Available once Supabase is configured.</p>
          ) : !data.configured ? (
            <div className="space-y-2 text-sm text-slate-600">
              <p>
                Add these to <code className="font-mono text-xs">.env.local</code> and restart (README → Meta setup):
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {data.missingEnv.map((name) => (
                  <li key={name}>
                    <code className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] text-amber-800">{name}</code>
                  </li>
                ))}
              </ul>
            </div>
          ) : hasAccounts ? (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {data.accounts.map((a) => (
                <AccountRow key={a.id} account={a} platform={platform} now={data.now} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">Not connected yet. {copy.empty}</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Recent posts</CardTitle>
            <CardDescription>Real results from the Graph API — nothing here is estimated.</CardDescription>
          </div>
          <Send className="size-4 text-slate-400" />
        </CardHeader>
        <CardContent className={data.publications.length ? "px-0 pb-0" : undefined}>
          {data.publications.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Clock className="size-4" />
              Nothing posted yet. Drop a video or photo into the Drive folder.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {data.publications.map((p) => (
                <PublicationRow key={p.id} pub={p} now={data.now} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function SocialPage({
  platform,
  searchParams,
}: {
  platform: Platform;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const copy = COPY[platform];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={copy.title} description={copy.description} />
      <Suspense fallback={null}>
        <Notice searchParams={searchParams} />
      </Suspense>
      <Suspense
        fallback={
          <div className="flex flex-col gap-6">
            <Skeleton className="h-48" />
            <Skeleton className="h-64" />
          </div>
        }
      >
        <Content platform={platform} />
      </Suspense>
    </div>
  );
}
