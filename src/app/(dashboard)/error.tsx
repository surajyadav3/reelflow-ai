"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function DashboardError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // Phase 8 forwards this to server-side error logging.
    console.error(error);
  }, [error]);

  return (
    <Card className="mx-auto mt-12 max-w-lg p-8 text-center">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-red-50 text-red-600">
        <TriangleAlert className="size-5" />
      </span>
      <h1 className="mt-4 text-base font-semibold text-slate-900">
        Something went wrong
      </h1>
      <p className="mt-1.5 text-sm text-slate-500">
        This section failed to load. Nothing was published or changed.
        {error.digest ? (
          <span className="mt-2 block font-mono text-xs text-slate-400">
            Reference: {error.digest}
          </span>
        ) : null}
      </p>
      <Button className="mt-6" variant="secondary" onClick={() => retry()}>
        <RefreshCw />
        Try again
      </Button>
    </Card>
  );
}
