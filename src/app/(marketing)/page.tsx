import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clapperboard,
  Crop,
  HardDriveDownload,
  LockKeyhole,
  PauseCircle,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GoogleDriveIcon, InstagramIcon } from "@/components/shared/brand-icons";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: { absolute: "ReelFlow AI — Drop it in Drive. It's on Instagram." },
  description:
    "ReelFlow AI watches a Google Drive folder, writes captions by watching each video, makes photos Instagram-ready and posts them when your followers are online.",
  robots: { index: true, follow: true },
};

const STEPS: { title: string; body: string; Icon: LucideIcon | typeof GoogleDriveIcon }[] = [
  {
    title: "Drop files in Google Drive",
    body: "Put videos and photos in one Drive folder. Videos become Reels, photos become feed posts. Nothing else to upload.",
    Icon: GoogleDriveIcon,
  },
  {
    title: "AI writes the caption",
    body: "Gemini watches each video or looks at each photo, then writes a hook, a few lines with searchable keywords, a call to action and hashtags. For Reels it also picks the cover frame.",
    Icon: Sparkles,
  },
  {
    title: "Posted at the right time",
    body: "Posts go out when your followers are most online, spaced apart so the feed isn't flooded. Choose autopilot or approve each post first.",
    Icon: InstagramIcon,
  },
];

const FEATURES: { title: string; body: string; Icon: LucideIcon }[] = [
  {
    title: "Instagram-ready photos",
    body: "PNG, WebP and other formats are converted to JPEG. Photos that are too tall or too wide get borders. Nothing is cropped.",
    Icon: Crop,
  },
  {
    title: "Best-time scheduling",
    body: "Uses your audience's online hours from Instagram insights, or prime time in your timezone until there's enough data.",
    Icon: CalendarClock,
  },
  {
    title: "Nothing stored",
    body: "Files are streamed from Drive straight to Instagram through short-lived signed links. No copies of your media are kept.",
    Icon: HardDriveDownload,
  },
  {
    title: "Encrypted connections",
    body: "Drive and Instagram tokens are encrypted at rest and never sent to the browser. Disconnecting deletes them.",
    Icon: LockKeyhole,
  },
  {
    title: "Pause any time",
    body: "One switch stops all posting, and another turns on approval so every post waits for a yes.",
    Icon: PauseCircle,
  },
  {
    title: "Checked before posting",
    body: "Every file is checked against Instagram's limits for size, length and shape before anything is sent.",
    Icon: ShieldCheck,
  },
];

export default function LandingPage() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-40 -z-10 mx-auto h-[36rem] max-w-5xl rounded-full bg-gradient-to-tr from-indigo-200 via-fuchsia-100 to-pink-200 opacity-60 blur-3xl"
        />
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.1fr_0.9fr] lg:pt-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white/70 px-3 py-1 text-xs font-medium text-indigo-700">
              <Sparkles className="size-3.5" aria-hidden />
              Google Drive → AI captions → Instagram
            </p>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              Drop it in Drive.
              <br />
              <span className="bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-pink-500 bg-clip-text text-transparent">
                It&apos;s on Instagram.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
              ReelFlow AI watches your Google Drive folder, writes each caption by actually watching the video, makes
              photos Instagram-ready and posts them when your followers are online. You don&apos;t have to open
              Instagram at all.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild className="h-11 px-5 text-[15px]">
                <Link href="/login">
                  Sign in to your dashboard
                  <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="secondary" className="h-11 px-5 text-[15px]">
                <Link href="#how-it-works">See how it works</Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-slate-500">Private workspace · access by invitation</p>
          </div>

          <FlowIllustration />
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-slate-100 bg-slate-50/60 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHeading eyebrow="How it works" title="Three steps, and you only do the first" />
          <ol className="mt-12 grid gap-6 md:grid-cols-3">
            {STEPS.map(({ title, body, Icon }, i) => (
              <li key={title} className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-slate-50 ring-1 ring-slate-200">
                    <Icon className="size-5 text-indigo-600" aria-hidden />
                  </span>
                  <span className="text-sm font-semibold text-slate-300">0{i + 1}</span>
                </div>
                <h3 className="mt-5 text-lg font-semibold text-slate-900">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 py-20">
        <div className="mx-auto max-w-6xl px-5">
          <SectionHeading eyebrow="Features" title="Everything between your folder and your feed" />
          <div className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ title, body, Icon }) => (
              <div key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="pb-24">
        <div className="mx-auto max-w-6xl px-5">
          <div className="relative overflow-hidden rounded-3xl bg-slate-900 px-8 py-14 text-center sm:px-16">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-fuchsia-500/30 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-indigo-500/30 blur-3xl"
            />
            <h2 className="relative text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Your next post is already in Drive.
            </h2>
            <p className="relative mx-auto mt-4 max-w-xl text-slate-300">
              Connect Google Drive and Instagram once. ReelFlow takes it from there.
            </p>
            <Button asChild className="relative mt-8 h-11 bg-white px-6 text-[15px] text-slate-900 hover:bg-slate-100">
              <Link href="/login">
                Open ReelFlow
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-semibold text-indigo-600">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">{title}</h2>
    </div>
  );
}

/** Drive file → AI caption → Instagram post, drawn with plain markup (no images to load). */
function FlowIllustration() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-indigo-900/5">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
          <GoogleDriveIcon className="size-4" />
          My Drive / posts
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {["from-amber-300 to-rose-400", "from-sky-300 to-indigo-500", "from-emerald-300 to-teal-500"].map((g, i) => (
            <div key={g} className={`relative aspect-[4/5] rounded-lg bg-gradient-to-br ${g}`}>
              {i === 0 ? (
                <span className="absolute bottom-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-black/40 text-white">
                  <Clapperboard className="size-3" />
                </span>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="mx-auto h-8 w-px bg-gradient-to-b from-slate-200 to-indigo-300" />

      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 shadow-lg shadow-indigo-900/5">
        <div className="flex items-center gap-2 text-xs font-medium text-indigo-700">
          <Sparkles className="size-4" />
          Caption written by AI
        </div>
        <p className="mt-2 text-sm font-medium text-slate-900">Sunday long run, 6 AM, and the park all to ourselves.</p>
        <p className="mt-1 text-xs text-slate-600">Tag who you&apos;re bringing next week 👇</p>
        <p className="mt-1 text-xs text-indigo-600">#runclub #morningrun #delhirunners</p>
      </div>

      <div className="mx-auto h-8 w-px bg-gradient-to-b from-indigo-300 to-pink-300" />

      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xl shadow-pink-900/5">
        <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 via-pink-500 to-purple-600">
          <InstagramIcon className="size-5 text-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Posted to Instagram</p>
          <p className="text-xs text-slate-500">Today, 7:30 PM · when your followers are online</p>
        </div>
        <CheckCircle2 className="size-5 text-emerald-500" />
      </div>
    </div>
  );
}
