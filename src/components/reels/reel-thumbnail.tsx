"use client";

import { Film } from "lucide-react";
import { useState } from "react";
import type { DataMode } from "@/lib/env";

/** 9:16 thumbnail through the authenticated proxy; falls back to an icon. */
export function ReelThumbnail({ driveFileId, mode }: { driveFileId: string; mode: DataMode }) {
  const [failed, setFailed] = useState(false);
  const showImage = mode === "live" && !failed;

  return (
    <div className="relative flex h-16 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-gradient-to-b from-slate-700 to-slate-900 text-slate-400">
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-gated proxy; next/image would cache it in a shared optimizer
        <img
          src={`/api/drive/thumbnail/${encodeURIComponent(driveFileId)}`}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <Film className="size-4" aria-hidden="true" />
      )}
    </div>
  );
}
