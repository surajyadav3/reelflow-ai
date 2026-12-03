import { Suspense } from "react";
import { MobileNav } from "@/components/shared/mobile-nav";
import { UserMenu } from "@/components/shared/user-menu";
import { Skeleton } from "@/components/ui/skeleton";

export function Topbar() {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-white/70 sm:px-6 lg:px-8">
      <MobileNav />
      <p className="text-sm font-semibold text-slate-900 lg:hidden">ReelFlow AI</p>
      <div className="ml-auto flex items-center gap-3">
        <Suspense fallback={<Skeleton className="h-8 w-40 rounded-full" />}>
          <UserMenu />
        </Suspense>
      </div>
    </header>
  );
}
