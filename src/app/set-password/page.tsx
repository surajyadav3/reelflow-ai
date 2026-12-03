import type { Metadata } from "next";
import { Suspense } from "react";
import { SetPasswordForm } from "@/app/set-password/set-password-form";
import { BrandMark } from "@/components/shared/brand-mark";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Set password" };

/** Reached only through a one-time link (/auth/confirm), which signs the user in. */
async function SetPasswordContent() {
  const admin = await requireAdmin();
  return (
    <>
      <p className="mt-1 text-sm text-slate-500">
        Choose a password for <span className="font-medium text-slate-700">{admin.email}</span>.
      </p>
      <div className="mt-6">
        <SetPasswordForm email={admin.email} />
      </div>
    </>
  );
}

export default function SetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <BrandMark />
        </div>
        <div className="rounded-2xl bg-white p-6 shadow-2xl shadow-black/40 sm:p-8">
          <h1 className="text-lg font-semibold text-slate-900">Set your password</h1>
          <Suspense fallback={<Skeleton className="mt-6 h-56" />}>
            <SetPasswordContent />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
