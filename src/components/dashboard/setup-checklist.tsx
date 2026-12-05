import { CircleCheck, Circle, Rocket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSetupSteps } from "@/services/setup";

/** Shown on the Overview until every connection is in place. */
export async function SetupChecklist() {
  const steps = await getSetupSteps();
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Get posting automatically</CardTitle>
          <CardDescription>
            {done} of {steps.length} done · connect your accounts here, then drop videos and photos into the Drive folder
          </CardDescription>
        </div>
        <Rocket className="size-4 text-slate-400" />
      </CardHeader>
      <CardContent className="px-0 pb-0">
        <div className="h-1 bg-slate-100">
          <div className="h-1 bg-indigo-600" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <ol className="divide-y divide-slate-100">
          {steps.map((step, i) => (
            <li key={step.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="flex min-w-0 items-start gap-3">
                {step.done ? (
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Done" />
                ) : (
                  <Circle className="mt-0.5 size-4 shrink-0 text-slate-300" aria-label="To do" />
                )}
                <div className="min-w-0">
                  <p className={step.done ? "text-sm text-slate-500" : "text-sm font-medium text-slate-800"}>
                    {i + 1}. {step.title}
                  </p>
                  {!step.done ? <p className="mt-0.5 max-w-2xl text-xs text-slate-500">{step.hint}</p> : null}
                </div>
              </div>
              {!step.done && step.action ? (
                <Button asChild size="sm">
                  <a href={step.action.href}>{step.action.label}</a>
                </Button>
              ) : null}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
