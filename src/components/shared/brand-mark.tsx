import { Clapperboard } from "lucide-react";
import Link from "next/link";

export function BrandMark() {
  return (
    <Link
      href="/dashboard"
      className="flex items-center gap-2.5 rounded-lg px-1 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-sm shadow-indigo-900/40">
        <Clapperboard className="size-4" />
      </span>
      <span className="text-[15px] font-semibold tracking-tight text-white">
        ReelFlow <span className="text-indigo-300">AI</span>
      </span>
    </Link>
  );
}
