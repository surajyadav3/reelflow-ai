import { CircleCheck, Plug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { IntegrationStatus } from "@/lib/integrations";

/** "Configured" vs "Awaiting configuration" — never claims a live connection. */
export function IntegrationPill({ status }: { status: IntegrationStatus }) {
  return status.configured ? (
    <Badge tone="success" title="Credentials found in environment">
      <CircleCheck />
      Credentials set
    </Badge>
  ) : (
    <Badge tone="warning" title={`Missing: ${status.missingEnv.join(", ")}`}>
      <Plug />
      Awaiting configuration
    </Badge>
  );
}
