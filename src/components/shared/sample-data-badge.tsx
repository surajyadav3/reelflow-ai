import { FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/**
 * Marks UI that renders mock data from src/mocks. Every screen that shows
 * sample data must display this so it can never be mistaken for real data.
 */
export function SampleDataBadge() {
  return (
    <Badge tone="sample" title="Illustrative data from src/mocks — not from your accounts">
      <FlaskConical />
      Sample data
    </Badge>
  );
}
