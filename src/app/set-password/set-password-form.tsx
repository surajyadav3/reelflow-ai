"use client";

import { KeyRound, LoaderCircle, TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import { setPassword, type SetPasswordState } from "@/app/set-password/actions";
import { Button } from "@/components/ui/button";

const inputClass =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60";

export function SetPasswordForm({ email }: { email: string }) {
  const [state, formAction, pending] = useActionState<SetPasswordState, FormData>(setPassword, {
    error: null,
  });

  return (
    <form action={formAction} className="space-y-4">
      {/* Lets password managers save the login under the right account. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />

      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      ) : null}

      <div className="space-y-1.5">
        <label htmlFor="password" className="text-sm font-medium text-slate-700">
          New password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          disabled={pending}
          className={inputClass}
          aria-describedby="password-help"
        />
        <p id="password-help" className="text-xs text-slate-500">
          At least 12 characters.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="confirm" className="text-sm font-medium text-slate-700">
          Confirm password
        </label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
          disabled={pending}
          className={inputClass}
        />
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
        {pending ? "Saving…" : "Set password and continue"}
      </Button>
    </form>
  );
}
