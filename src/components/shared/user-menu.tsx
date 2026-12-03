import { LogOut } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { getCurrentAdmin } from "@/lib/auth";
import { getDataMode } from "@/lib/env";

/** Reads the session — render inside <Suspense>. */
export async function UserMenu() {
  if (getDataMode() === "preview") {
    return (
      <span className="hidden items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 sm:inline-flex">
        <span className="size-1.5 rounded-full bg-amber-400" aria-hidden="true" />
        Preview mode — Supabase not configured
      </span>
    );
  }

  const admin = await getCurrentAdmin();
  if (!admin) return null;

  return (
    <div className="flex items-center gap-2">
      <span className="hidden max-w-56 truncate text-sm text-slate-600 sm:block" title={admin.email}>
        {admin.email}
      </span>
      <span
        className="flex size-8 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white uppercase"
        aria-hidden="true"
      >
        {admin.email.charAt(0)}
      </span>
      <form action={signOut}>
        <button
          type="submit"
          className="flex size-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="size-4" />
        </button>
      </form>
    </div>
  );
}
