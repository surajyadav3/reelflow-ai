import { CircleCheck, ExternalLink, Folder, PlugZap, TriangleAlert } from "lucide-react";
import { DisconnectButton, FolderForm, ScanButton } from "@/components/reels/drive-controls";
import { GoogleDriveIcon } from "@/components/shared/brand-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { driveFolderUrl } from "@/lib/drive/folder-id";
import type { DataMode } from "@/lib/env";
import { formatRelative } from "@/lib/time";
import type { DriveSource } from "@/types/reels";

const CONNECT_HREF = "/api/integrations/google/connect";

export function DriveSourceCard({
  drive,
  mode,
  now,
}: {
  drive: DriveSource;
  mode: DataMode;
  now: number;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 ring-1 ring-slate-200">
            <GoogleDriveIcon className="size-5" />
          </span>
          <div>
            <CardTitle>Source folder</CardTitle>
            <CardDescription>
              New videos in this Google Drive folder are added automatically. Nothing is copied
              or stored — videos are streamed from Drive when published.
            </CardDescription>
          </div>
        </div>
        <SourceBadge drive={drive} />
      </CardHeader>
      <CardContent>
        <SourceBody drive={drive} mode={mode} now={now} />
      </CardContent>
    </Card>
  );
}

function SourceBadge({ drive }: { drive: DriveSource }) {
  if (drive.kind === "awaiting_configuration") return <Badge tone="warning"><PlugZap />Awaiting configuration</Badge>;
  if (drive.kind === "not_connected") return <Badge tone="neutral"><PlugZap />Not connected</Badge>;
  if (!drive.healthy) return <Badge tone="danger"><TriangleAlert />Needs reconnect</Badge>;
  return <Badge tone="success"><CircleCheck />Connected</Badge>;
}

function SourceBody({ drive, mode, now }: { drive: DriveSource; mode: DataMode; now: number }) {
  if (drive.kind === "awaiting_configuration") {
    return (
      <div className="space-y-2 text-sm text-slate-600">
        <p>Add these to <code className="font-mono text-xs">.env.local</code> and restart the app (see README → Google Drive setup):</p>
        <ul className="flex flex-wrap gap-1.5">
          {drive.missingEnv.map((name) => (
            <li key={name}>
              <code className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[11px] text-amber-800">{name}</code>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (drive.kind === "not_connected") {
    return (
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Sign in with the Google account that owns (or can see) your Reels folder. ReelFlow
          asks for read-only access.
        </p>
        <Button asChild className="shrink-0">
          <a href={CONNECT_HREF}>
            <GoogleDriveIcon className="size-4" />
            Connect Google Drive
          </a>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-slate-500">Google account</dt>
        <dd className="text-slate-800">{drive.accountEmail ?? "—"}</dd>
        <dt className="text-slate-500">Folder</dt>
        <dd className="min-w-0 text-slate-800">
          {drive.folder ? (
            <a
              href={mode === "live" ? driveFolderUrl(drive.folder.id) : undefined}
              target="_blank"
              rel="noreferrer"
              className="inline-flex max-w-full items-center gap-1.5 font-medium hover:text-indigo-600"
            >
              <Folder className="size-4 shrink-0 text-slate-400" />
              <span className="truncate">{drive.folder.name}</span>
              {mode === "live" ? <ExternalLink className="size-3.5 shrink-0 text-slate-400" /> : null}
            </a>
          ) : (
            <span className="text-amber-700">No folder chosen yet</span>
          )}
        </dd>
        <dt className="text-slate-500">Last checked</dt>
        <dd className="text-slate-800">
          {drive.lastSyncedAt ? (
            <time dateTime={drive.lastSyncedAt}>{formatRelative(drive.lastSyncedAt, now)}</time>
          ) : (
            "Not yet"
          )}
          {drive.folder && drive.healthy ? (
            <span className="text-slate-400"> · checks for new videos every minute</span>
          ) : null}
        </dd>
      </dl>

      {drive.lastError ? (
        <p className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {drive.lastError}
        </p>
      ) : null}

      {!drive.healthy ? (
        <Button asChild>
          <a href={CONNECT_HREF}>
            <GoogleDriveIcon className="size-4" />
            Reconnect Google Drive
          </a>
        </Button>
      ) : drive.folder ? (
        <details className="group">
          <summary className="cursor-pointer text-sm font-medium text-indigo-600 select-none hover:text-indigo-500">
            Change folder
          </summary>
          <div className="mt-2">
            <FolderForm mode={mode} submitLabel="Switch folder" />
          </div>
        </details>
      ) : (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-800">Paste the link to your Reels folder</p>
          <FolderForm mode={mode} />
          <p className="text-xs text-slate-500">
            Open the folder in Google Drive and copy the address bar. Videos directly inside it are
            watched (not subfolders).
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
        {drive.folder && drive.healthy ? <ScanButton mode={mode} queued={drive.scanQueued} /> : null}
        <DisconnectButton mode={mode} />
      </div>
    </div>
  );
}
