import { ArrowUpRight, CircleDashed, Construction } from "lucide-react";
import Link from "next/link";
import { IntegrationPill } from "@/components/shared/integration-pill";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MODULES, type ModuleKey } from "@/config/navigation";
import { getIntegrationStatus } from "@/lib/integrations";

/**
 * Honest placeholder for modules that are not built yet: states the phase,
 * what the module will do, and which credentials it is waiting on.
 */
export function ModulePlaceholder({ moduleKey }: { moduleKey: ModuleKey }) {
  const mod = MODULES[moduleKey];
  const Icon = mod.icon;
  const integrations = mod.integrations.map(getIntegrationStatus);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={mod.title}
        description={mod.description}
        meta={
          <Badge tone="neutral">
            <Construction />
            Planned · Phase {mod.phase}
          </Badge>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardContent className="flex flex-col items-center px-6 py-12 text-center">
            <span className="flex size-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-8 ring-indigo-50/50">
              <Icon className="size-6" />
            </span>
            <h2 className="mt-5 text-base font-semibold text-slate-900">
              {mod.title} is not built yet
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-500">
              This section becomes functional in Phase {mod.phase}. Nothing on this
              page is connected to real data yet.
            </p>
            <ul className="mt-8 w-full max-w-md space-y-2.5 text-left">
              {mod.features.map((feature) => (
                <li key={feature} className="flex gap-2.5 text-sm text-slate-600">
                  <CircleDashed className="mt-0.5 size-4 shrink-0 text-slate-300" />
                  {feature}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="h-fit lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Required integrations</CardTitle>
              <CardDescription>
                Credentials this module needs before it can run.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-slate-100">
              {integrations.map((integration) => (
                <li
                  key={integration.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">
                      {integration.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Phase {integration.phase}
                    </p>
                  </div>
                  <IntegrationPill status={integration} />
                </li>
              ))}
            </ul>
            <Link
              href="/settings"
              className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500"
            >
              View all integrations
              <ArrowUpRight className="size-3.5" />
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
