"use client";

import { LoaderCircle, Pause, Play, Save } from "lucide-react";
import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  setPublishingPaused,
  updatePublishingSettings,
  type ActionResult,
} from "@/app/(dashboard)/settings/actions";
import { Button } from "@/components/ui/button";
import { renderCaption } from "@/lib/publishing/caption";
import type { AutomationSettings } from "@/services/settings";

const fieldClass =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

const SAMPLE_FILE = "summer-sale_red-sneakers.mp4";

export function PauseButton({ paused }: { paused: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant={paused ? "primary" : "secondary"}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setPublishingPaused(!paused);
          if (result?.ok) toast.success(result.message);
          else toast.error(result?.message ?? "Could not update.");
        })
      }
    >
      {pending ? <LoaderCircle className="animate-spin" /> : paused ? <Play /> : <Pause />}
      {paused ? "Resume posting" : "Pause posting"}
    </Button>
  );
}

export function PublishingForm({ settings }: { settings: AutomationSettings }) {
  const [result, formAction, pending] = useActionState<ActionResult, FormData>(updatePublishingSettings, null);
  const [template, setTemplate] = useState(settings.captionTemplate);
  const [hashtags, setHashtags] = useState(settings.defaultHashtags.join(" "));

  useEffect(() => {
    if (!result) return;
    if (result.ok) toast.success(result.message);
    else toast.error(result.message);
  }, [result]);

  const preview = renderCaption(template || "{title}", { fileName: SAMPLE_FILE }, hashtags.split(/[\s,]+/));

  return (
    <form action={formAction} className="space-y-5">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-800">When a new video or photo passes the checks</legend>
        {[
          {
            value: "auto",
            title: "Post automatically",
            help: "It's scheduled in the next free slot and posted without review.",
          },
          {
            value: "approval",
            title: "Ask me first",
            help: "It waits in the Reels Library until you approve it.",
          },
        ].map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-indigo-500 has-[:checked]:bg-indigo-50/50"
          >
            <input
              type="radio"
              name="mode"
              value={option.value}
              defaultChecked={(option.value === "approval") === settings.requireApproval}
              className="mt-0.5 size-4 accent-indigo-600"
            />
            <span>
              <span className="block text-sm font-medium text-slate-800">{option.title}</span>
              <span className="block text-xs text-slate-500">{option.help}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="postSpacingMinutes" className="text-sm font-medium text-slate-800">
          Minutes between posts
        </label>
        <input
          id="postSpacingMinutes"
          name="postSpacingMinutes"
          type="number"
          min={0}
          max={1440}
          step={1}
          required
          defaultValue={settings.postSpacingMinutes}
          className={`${fieldClass} max-w-32`}
          aria-describedby="spacing-help"
        />
        <p id="spacing-help" className="text-xs text-slate-500">
          Dropping many files at once posts them one by one, this far apart. Instagram allows about 50 posts a day; Facebook 30 Reels a day.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="captionTemplate" className="text-sm font-medium text-slate-800">
          Caption template
        </label>
        <textarea
          id="captionTemplate"
          name="captionTemplate"
          rows={3}
          maxLength={2000}
          required
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          className={fieldClass}
          aria-describedby="template-help"
        />
        <p id="template-help" className="text-xs text-slate-500">
          <code className="rounded bg-slate-100 px-1">{"{title}"}</code> becomes the file name as words. AI captions replace this in a later phase.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="hashtags" className="text-sm font-medium text-slate-800">
          Hashtags added to every post
        </label>
        <input
          id="hashtags"
          name="hashtags"
          value={hashtags}
          onChange={(e) => setHashtags(e.target.value)}
          placeholder="#reels #newarrivals"
          className={fieldClass}
        />
      </div>

      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3">
        <p className="text-xs font-medium text-slate-500">Preview for “{SAMPLE_FILE}”</p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{preview}</p>
      </div>

      <Button type="submit" disabled={pending}>
        {pending ? <LoaderCircle className="animate-spin" /> : <Save />}
        {pending ? "Saving…" : "Save publishing settings"}
      </Button>
    </form>
  );
}
