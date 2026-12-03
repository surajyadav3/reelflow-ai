import { Sparkles } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ActiveNav } from "@/components/shared/active-nav";
import { BrandMark } from "@/components/shared/brand-mark";
import { NavLinkList } from "@/components/shared/nav-link-list";

/** Shared contents of the desktop sidebar and the mobile drawer. */
export function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-5">
        <BrandMark />
      </div>
      <div className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4">
        {/* usePathname needs a Suspense boundary under Cache Components */}
        <Suspense fallback={<NavLinkList pathname={null} />}>
          <ActiveNav onNavigate={onNavigate} />
        </Suspense>
      </div>
      <div className="p-3">
        <Link
          href="/settings"
          onClick={onNavigate}
          className="block rounded-xl border border-white/10 bg-white/5 p-3.5 transition-colors hover:bg-white/[0.08]"
        >
          <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
            <Sparkles className="size-3.5 text-amber-300" />
            Build progress · Phase 4 of 8
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Drive watch and automatic posting to Instagram & Facebook are ready. Integration status is in Settings.
          </p>
        </Link>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/5 bg-slate-950 lg:block">
      <SidebarBody />
    </aside>
  );
}
