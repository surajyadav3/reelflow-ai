import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { IntegrationPill } from "@/components/shared/integration-pill";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getIntegrationStatuses } from "@/lib/integrations";

/** Real (not sample) status: reads which credentials are present on the server. */
export function IntegrationHealth() {
  const statuses = getIntegrationStatuses();
  const ready = statuses.filter((s) => s.configured).length;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Integrations</CardTitle>
          <CardDescription>
            {ready} of {statuses.length} have credentials set
          </CardDescription>
        </div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-500"
        >
          Settings
          <ArrowUpRight className="size-3.5" />
        </Link>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {statuses.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3">
              <span className="truncate text-sm text-slate-700">{s.name}</span>
              <IntegrationPill status={s} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
