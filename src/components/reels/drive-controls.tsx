"use client";

import { FolderSearch, LoaderCircle, RefreshCw, Unplug } from "lucide-react";
import { useActionState, useEffect, useTransition } from "react";
import { toast } from "sonner";
import {
  disconnectDrive,
  scanDriveNow,
  setDriveFolder,
  type ActionResult,
} from "@/app/(dashboard)/reels/actions";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { DataMode } from "@/lib/env";

const sampleToast = () =>
  toast.info("Sample data — nothing was changed.", {
    description: "Configure Supabase and Google Drive to use the real folder.",
  });

function report(result: ActionResult) {
  if (!result) return;
  if (result.ok) toast.success(result.message);
  else toast.error(result.message);
}

export function FolderForm({
  mode,
  defaultValue,
  submitLabel = "Watch folder",
}: {
  mode: DataMode;
  defaultValue?: string;
  submitLabel?: string;
}) {
  const [result, formAction, pending] = useActionState<ActionResult, FormData>(setDriveFolder, null);
  useEffect(() => report(result), [result]);

  return (
    <form
      action={mode === "live" ? formAction : undefined}
      onSubmit={mode === "live" ? undefined : (e) => (e.preventDefault(), sampleToast())}
      className="flex flex-col gap-2 sm:flex-row"
    >
      <label htmlFor="folder" className="sr-only">
        Google Drive folder link
      </label>
      <input
        id="folder"
        name="folder"
        required
        defaultValue={defaultValue}
        placeholder="https://drive.google.com/drive/folders/…"
        autoComplete="off"
        spellCheck={false}
        disabled={pending}
        className="block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
      />
      <Button type="submit" disabled={pending} className="shrink-0">
        {pending ? <LoaderCircle className="animate-spin" /> : <FolderSearch />}
        {pending ? "Checking…" : submitLabel}
      </Button>
    </form>
  );
}

export function ScanButton({ mode, queued }: { mode: DataMode; queued: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending || queued}
      onClick={() =>
        mode === "live" ? startTransition(async () => report(await scanDriveNow())) : sampleToast()
      }
    >
      <RefreshCw className={pending || queued ? "animate-spin" : undefined} />
      {queued ? "Scan queued" : "Scan now"}
    </Button>
  );
}

export function DisconnectButton({ mode }: { mode: DataMode }) {
  const [pending, startTransition] = useTransition();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" size="sm" disabled={pending}>
          <Unplug />
          Disconnect
        </Button>
      }
      title="Disconnect Google Drive?"
      description="ReelFlow stops watching the folder and Google access is revoked. Reels already in the library are kept, but can't be published until you reconnect."
      confirmLabel="Disconnect"
      destructive
      onConfirm={() =>
        mode === "live" ? startTransition(async () => report(await disconnectDrive())) : sampleToast()
      }
    />
  );
}
