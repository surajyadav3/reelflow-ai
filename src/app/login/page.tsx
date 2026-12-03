import { ArrowRight, Database } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/app/login/login-form";
import { BrandMark } from "@/components/shared/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { getDataMode, isPreviewAllowed } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  not_authorized: "This account is not on the admin allowlist.",
  link_invalid: "That link is invalid or has expired. Ask for a new one.",
};

async function LoginFormWithParams({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const error = typeof params.error === "string" ? ERRORS[params.error] : undefined;
  return <LoginForm next={next} notice={error} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  const live = getDataMode() === "live";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <BrandMark />
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-2xl shadow-black/40 sm:p-8">
          <h1 className="text-lg font-semibold text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">
            Administrators only. Accounts are created in Supabase.
          </p>

          <div className="mt-6">
            {live ? (
              <Suspense
                fallback={
                  <div className="space-y-4">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                    <Skeleton className="h-9" />
                  </div>
                }
              >
                <LoginFormWithParams {...props} />
              </Suspense>
            ) : (
              <div className="space-y-4">
                <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                  <Database className="mt-0.5 size-4 shrink-0" />
                  Supabase is not configured yet, so sign-in is unavailable. Add the
                  Supabase variables to .env.local (see README).
                </p>
                {isPreviewAllowed() ? (
                  <Link
                    href="/dashboard"
                    className="flex items-center justify-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-500"
                  >
                    Continue in preview mode (sample data)
                    <ArrowRight className="size-4" />
                  </Link>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
