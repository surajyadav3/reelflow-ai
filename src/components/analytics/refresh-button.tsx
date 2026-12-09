"use client";

import { LoaderCircle, RefreshCw } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { refreshAnalyticsNow } from "@/app/(dashboard)/analytics/actions";
import { Button } from "@/components/ui/button";

export function RefreshAnalyticsButton({ disabled }: { disabled?: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await refreshAnalyticsNow();
          if (result?.ok) toast.success(result.message);
          else toast.error(result?.message ?? "Could not refresh.");
        })
      }
    >
      {pending ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
      Refresh numbers
    </Button>
  );
}
