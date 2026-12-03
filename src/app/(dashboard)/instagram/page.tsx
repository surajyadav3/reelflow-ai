import type { Metadata } from "next";
import { SocialPage } from "@/components/social/social-page";
import { MODULES } from "@/config/navigation";

export const metadata: Metadata = { title: MODULES.instagram.title };

export default function Page(props: PageProps<"/instagram">) {
  return <SocialPage platform="instagram" searchParams={props.searchParams} />;
}
