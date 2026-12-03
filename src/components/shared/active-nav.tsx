"use client";

import { usePathname } from "next/navigation";
import { NavLinkList } from "@/components/shared/nav-link-list";

/** Sidebar links with the current route highlighted. Render inside <Suspense>. */
export function ActiveNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return <NavLinkList pathname={pathname} onNavigate={onNavigate} />;
}
