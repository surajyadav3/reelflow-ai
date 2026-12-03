import {
  Ban,
  CircleCheck,
  CircleDashed,
  CircleX,
  Clock,
  Hourglass,
  LoaderCircle,
  ScanSearch,
  Send,
  Upload,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { REEL_STATUS_LABELS, type ReelStatus } from "@/types/domain";

const STATUS_STYLE: Record<ReelStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  uploaded: { tone: "neutral", icon: Upload },
  processing: { tone: "info", icon: LoaderCircle },
  product_identified: { tone: "accent", icon: ScanSearch },
  content_generated: { tone: "accent", icon: WandSparkles },
  awaiting_approval: { tone: "warning", icon: Hourglass },
  scheduled: { tone: "info", icon: Clock },
  publishing: { tone: "info", icon: Send },
  published: { tone: "success", icon: CircleCheck },
  failed: { tone: "danger", icon: CircleX },
  rejected: { tone: "neutral", icon: Ban },
};

/** Status is always icon + label — never colour alone. */
export function StatusBadge({
  status,
  className,
}: {
  status: ReelStatus;
  className?: string;
}) {
  const style = STATUS_STYLE[status] ?? { tone: "neutral", icon: CircleDashed };
  const Icon = style.icon;
  return (
    <Badge tone={style.tone} className={className}>
      <Icon />
      {REEL_STATUS_LABELS[status]}
    </Badge>
  );
}
