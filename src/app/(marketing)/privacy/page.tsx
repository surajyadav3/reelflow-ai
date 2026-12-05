import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "../legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What ReelFlow AI collects, why, where it is kept and how to delete it.",
  robots: { index: true, follow: true },
};

/**
 * Keep this in step with the code: scopes (lib/google, lib/meta), what is stored
 * (supabase/migrations), retention (run_maintenance) and the AI provider.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="4 December 2026">
      <p>
        ReelFlow AI (“ReelFlow”, “we”) is a private tool that publishes photos and videos from a Google Drive folder
        to Instagram. Only people invited by the workspace administrator can sign in. This policy explains what
        ReelFlow collects when you use it and connect your accounts.
      </p>

      <Section title="What we collect">
        <ul>
          <li>
            <strong>Your ReelFlow account:</strong> your email address and a password managed by our authentication
            provider (Supabase). We never see your password.
          </li>
          <li>
            <strong>Google Drive (read-only):</strong> your Google account email and access to read the files in the
            folder you choose. We store file metadata such as name, type, size, dimensions and duration. We read the
            files themselves only while writing a caption and while Instagram downloads them for posting.
          </li>
          <li>
            <strong>Instagram (through Facebook Login):</strong> the IDs, names and usernames of the Instagram
            professional accounts and linked Facebook Pages you select, an access token for each, and insights we use
            for scheduling and reporting, such as when your followers are online and how posts perform.
          </li>
          <li>
            <strong>What ReelFlow creates:</strong> captions, schedules, post status, links to published posts and an
            activity log.
          </li>
        </ul>
      </Section>

      <Section title="How we use it">
        <ul>
          <li>To detect new files in your Drive folder and check that they meet Instagram&apos;s requirements.</li>
          <li>To write captions with AI and convert photos to a format Instagram accepts.</li>
          <li>To publish to the accounts you connected, at the times you allow, and show you the results.</li>
        </ul>
        <p>
          We don&apos;t sell your data, show you ads or use it to build profiles. We use data from Google and Meta
          only to provide these features.
        </p>
      </Section>

      <Section title="Your media">
        <p>
          ReelFlow does not keep copies of your photos or videos. When posting, Instagram downloads each file through
          a signed link that expires after a few hours, and the file is streamed from Google Drive. Photos may be
          converted to JPEG on the way. The converted copy is not stored.
        </p>
      </Section>

      <Section title="AI captions">
        <p>
          To write a caption, the video or photo is sent to Google&apos;s Gemini API. Video files are deleted from
          Gemini right after the caption is written; Gemini removes any it still holds after 48 hours. ReelFlow
          currently uses Gemini&apos;s free tier, under which{" "}
          <strong>Google may use the content to improve its products</strong>. If AI captions are switched off, no
          media is sent to Gemini and captions are made from a template.
        </p>
      </Section>

      <Section title="Where it is kept and how it is protected">
        <ul>
          <li>The database is hosted by Supabase in Mumbai, India. The app runs on Vercel.</li>
          <li>
            Access tokens for Google and Meta are encrypted with AES-256-GCM before they are stored, and they are
            never sent to your browser.
          </li>
          <li>Access to data is restricted to signed-in administrators by row-level security.</li>
        </ul>
      </Section>

      <Section title="How long we keep it">
        <ul>
          <li>Connection tokens: until you disconnect the account. Disconnecting deletes them immediately.</li>
          <li>Activity log: 180 days. Background job records: 14 days (60 days for failed jobs).</li>
          <li>File details, captions and post history: while the workspace exists, or until you ask us to delete them.</li>
        </ul>
      </Section>

      <Section id="data-deletion" title="Deleting your data">
        <ul>
          <li>
            <strong>Disconnect in ReelFlow:</strong> in the dashboard, disconnecting Google Drive or Instagram deletes
            the stored tokens straight away.
          </li>
          <li>
            <strong>Remove ReelFlow&apos;s access from your accounts:</strong> Google at{" "}
            <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a>. For Facebook and
            Instagram, go to Facebook Settings → Apps and websites.
          </li>
          <li>
            <strong>Delete everything:</strong> ask the administrator of your ReelFlow workspace. All of your data
            (account, file details, captions, post history and tokens) will be deleted within 30 days. Posts already
            published to Instagram stay on Instagram until you delete them there.
          </li>
        </ul>
      </Section>

      <Section title="Google API data">
        <p>
          ReelFlow requests read-only access to Google Drive (<code>drive.readonly</code>) and your email address, and
          uses them only to find, read and publish files from the folder you choose. Google user data is not sold,
          used for advertising or read by people, except with your permission or where the law requires it.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          If this policy changes, the date above will change. Material changes will be shown in the dashboard. See
          also the <Link href="/terms">terms of use</Link>.
        </p>
      </Section>
    </LegalPage>
  );
}
