"use client";

import { LoaderCircle, Save } from "lucide-react";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { updateAutomationSettings, type ActionResult } from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import type { AutomationSettings } from "@/services/settings";
import { PLATFORM_LABELS, PLATFORMS } from "@/types/domain";

const fieldClass =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

export function AutomationForm({
  settings,
  timezones,
}: {
  settings: AutomationSettings;
  timezones: string[];
}) {
  const [result, formAction, pending] = useActionState<ActionResult, FormData>(
    updateAutomationSettings,
    null,
  );

  useEffect(() => {
    if (!result) return;
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
  }, [result]);

  return (
    <form action={formAction} className="space-y-5">
      <div className="space-y-1.5">
        <label htmlFor="matchConfidenceThreshold" className="text-sm font-medium text-slate-800">
          Product match confidence threshold
        </label>
        <input
          id="matchConfidenceThreshold"
          name="matchConfidenceThreshold"
          type="number"
          min={0.5}
          max={0.99}
          step={0.01}
          required
          defaultValue={settings.matchConfidenceThreshold.toFixed(2)}
          className={fieldClass}
          aria-describedby="threshold-help"
        />
        <p id="threshold-help" className="text-xs text-slate-500">
          Matches below this need manual confirmation (0.50–0.99).
        </p>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium text-slate-800">Post to</legend>
        <div className="flex gap-4 pt-1">
          {PLATFORMS.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                name="defaultPlatforms"
                value={p}
                defaultChecked={settings.defaultPlatforms.includes(p)}
                className="size-4 rounded border-slate-300 accent-indigo-600"
              />
              {PLATFORM_LABELS[p]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="timezone" className="text-sm font-medium text-slate-800">
          Timezone
        </label>
        <select id="timezone" name="timezone" defaultValue={settings.timezone} className={fieldClass}>
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz.replaceAll("_", " ")}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-500">Used for schedules and daily charts.</p>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" /> : <Save />}
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}
