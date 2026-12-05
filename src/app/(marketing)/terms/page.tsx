import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "../legal";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The terms for using ReelFlow AI.",
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <LegalPage title="Terms of use" updated="4 December 2026">
      <p>
        These terms apply to your use of ReelFlow AI (“ReelFlow”). By signing in you agree to them. ReelFlow is a
        private tool, and access is by invitation from the workspace administrator.
      </p>

      <Section title="Your content and accounts">
        <ul>
          <li>
            You keep all rights to your photos, videos and captions. You permit ReelFlow to read, convert and publish
            them to the accounts you connect, only so that it can provide the service.
          </li>
          <li>
            You must own or have the rights to everything you publish, and you must have permission to manage the
            Instagram and Facebook accounts you connect.
          </li>
          <li>
            You remain responsible for what is posted, including AI-written captions. Use approval mode if you want to
            review posts before they go out.
          </li>
        </ul>
      </Section>

      <Section title="Third-party services">
        <p>
          ReelFlow relies on Google Drive, Google Gemini, Instagram and Facebook (Meta), Supabase and Vercel. Your use
          of those services is also governed by their own terms. Their limits, outages or policy changes can delay or
          stop posting, for example Instagram&apos;s daily publishing limit.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>
          Don&apos;t use ReelFlow to post content that is unlawful, infringing, deceptive or against Instagram&apos;s
          Community Guidelines, and don&apos;t try to access other people&apos;s accounts or data.
        </p>
      </Section>

      <Section title="No warranty">
        <p>
          ReelFlow is provided “as is”. We work to keep it reliable, but we don&apos;t guarantee that every post will
          be published, or published on time. To the extent the law allows, we aren&apos;t liable for indirect losses
          arising from its use.
        </p>
      </Section>

      <Section title="Ending access">
        <p>
          You can disconnect your accounts at any time. The administrator can remove access. How data is deleted is
          described in the <Link href="/privacy#data-deletion">privacy policy</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
