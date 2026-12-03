import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";
import { MODULES } from "@/config/navigation";

export const metadata: Metadata = { title: MODULES.matching.title };

export default function Page() {
  return <ModulePlaceholder moduleKey="matching" />;
}
