import { Clapperboard } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

/** Public pages: landing, privacy policy, terms. No sign-in needed (see proxy.ts). */
export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-sm">
              <Clapperboard className="size-4" aria-hidden />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-slate-900">
              ReelFlow <span className="text-indigo-600">AI</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-sm" aria-label="Main">
            <Link href="/#how-it-works" className="hidden rounded-lg px-3 py-2 text-slate-600 hover:text-slate-900 sm:block">
              How it works
            </Link>
            <Link href="/#features" className="hidden rounded-lg px-3 py-2 text-slate-600 hover:text-slate-900 sm:block">
              Features
            </Link>
            <Button asChild size="sm" className="ml-2">
              <Link href="/login">Sign in</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 ReelFlow AI · Drive to Instagram, on autopilot.</p>
          <nav className="flex gap-5" aria-label="Legal">
            <Link href="/privacy" className="hover:text-slate-900">
              Privacy policy
            </Link>
            <Link href="/terms" className="hover:text-slate-900">
              Terms
            </Link>
            <Link href="/privacy#data-deletion" className="hover:text-slate-900">
              Data deletion
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
