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

export type PublishingExtras = {
  ai: { on: boolean; model: string | null };
  peak: { label: string; source: "audience" | "default" | "off" };
};

export function PublishingForm({ settings, extras }: { settings: AutomationSettings; extras: PublishingExtras }) {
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
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="bestTime"
            defaultChecked={settings.bestTimePosting}
            className="mt-0.5 size-4 rounded border-slate-300 accent-indigo-600"
          />
          <span>
            <span className="block text-sm font-medium text-slate-800">Post when followers are most online</span>
            <span className="block text-xs text-slate-500">
              {extras.peak.source === "audience"
                ? `Learned from your Instagram followers: ${extras.peak.label}.`
                : `Using prime time until Instagram has data (needs 100+ followers): ${extras.peak.label}.`}
            </span>
          </span>
        </label>
      </div>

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

      <div
        className={
          extras.ai.on
            ? "rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-sm text-emerald-900"
            : "rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        }
      >
        {extras.ai.on ? (
          <>
            <p className="font-medium">AI captions are on ({extras.ai.model})</p>
            <p className="mt-0.5 text-xs">
              Gemini watches each video or photo and writes an attention-grabbing first line, short body text, a call to action (shop for products, engagement
              otherwise) and 3–5 targeted hashtags, with separate Instagram and Facebook versions. The template below is only used if AI fails.
            </p>
          </>
        ) : (
          <>
            <p className="font-medium">AI captions are off</p>
            <p className="mt-0.5 text-xs">
              Add a free <code>GEMINI_API_KEY</code> (aistudio.google.com) and Gemini will watch each file and write the captions. Until then the template is used.
            </p>
          </>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="captionGuidelines" className="text-sm font-medium text-slate-800">
          Brand notes for AI captions <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <textarea
          id="captionGuidelines"
          name="captionGuidelines"
          rows={3}
          maxLength={1000}
          defaultValue={settings.captionGuidelines}
          placeholder="e.g. We're Oshi Dori, an anime merch store. Friendly, playful tone. Shop link is in bio. Never mention prices."
          className={fieldClass}
        />
        <p className="text-xs text-slate-500">Who you are, your tone, words to use or avoid. The AI never invents prices or offers.</p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="captionTemplate" className="text-sm font-medium text-slate-800">
          {extras.ai.on ? "Fallback caption template" : "Caption template"}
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
          <code className="rounded bg-slate-100 px-1">{"{title}"}</code> becomes the file name as words.
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="hashtags" className="text-sm font-medium text-slate-800">
          Brand hashtags added to every post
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
