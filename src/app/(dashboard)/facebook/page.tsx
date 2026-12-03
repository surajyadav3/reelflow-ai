import type { Metadata } from "next";
import { SocialPage } from "@/components/social/social-page";
import { MODULES } from "@/config/navigation";

export const metadata: Metadata = { title: MODULES.facebook.title };

export default function Page(props: PageProps<"/facebook">) {
  return <SocialPage platform="facebook" searchParams={props.searchParams} />;
}
