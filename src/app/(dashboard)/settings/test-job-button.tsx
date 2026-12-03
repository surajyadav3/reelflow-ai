"use client";

import { FlaskConical, LoaderCircle } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { queueTestJob } from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";

export function TestJobButton() {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await queueTestJob();
          if (result?.ok) toast.success(result.message);
          else toast.error(result?.message ?? "Something went wrong.");
        })
      }
    >
      {pending ? <LoaderCircle className="animate-spin" /> : <FlaskConical />}
      Queue test job
    </Button>
  );
}
