# ReelFlow AI: Project Overview

*Last updated: 3 December 2026. Status: Phases 1–4 complete; Phase 5 next.*

This document explains what ReelFlow AI is, how it works and where it stands. Setup steps,
commands and environment variables are in the [README](../README.md).

---

## 1. What it is

ReelFlow AI is a private admin dashboard that posts short videos (Reels) and photos to
**Instagram** and **Facebook** automatically.

The workflow it automates:

1. You drop a finished video or photo into one **Google Drive folder**.
2. ReelFlow finds the new file within a minute and checks it against Instagram's and Facebook's
   upload rules.
3. It writes a caption from your template and hashtags. AI captions and product links come in
   Phase 6.
4. Depending on your setting, it either **posts automatically** or **waits for your approval**.
5. It publishes through the **official Meta Graph API** and spaces posts apart (default
   30 minutes), so a full folder goes out over hours, not all at once.

Only admins on an allowlist can sign in. There is no public sign-up.

### Goals and constraints

| Goal | How it's met |
|---|---|
| **$0/month to run** | Free tiers only: Vercel Hobby, Supabase Free, Google Drive API, Meta Graph API, Gemini free tier (Phase 6). |
| **Nothing to babysit** | No worker server. The database's own scheduler (pg_cron) runs the job queue every minute. |
| **No duplicate or lost posts** | Persistent job queue with retries; a unique index stops the same file posting twice to the same account. |
| **Official APIs only** | Meta Graph API v27.0 and Google Drive v3. No scraping or browser automation of Instagram or Facebook. |
| **Upgrade later, not now** | Paid options (Vercel Pro, paid AI, storage) are documented rather than built. |

---

## 2. How it works

```
Google Drive folder
      │  (changes feed, checked every minute)
      ▼
Next.js app on Vercel ───────── streams file ─────────▶ Meta Graph API
      │   ▲                                            (Instagram + Facebook)
      ▼   │ every minute: POST /api/cron/tick
Supabase Postgres + Auth
(reels, publications, jobs, settings, activity log)
```

### Key design decisions

- **Files are never stored.** When Meta needs a file, it downloads it from
  `/api/media/<signed link>`. That route streams the bytes straight from Drive. The link is
  HMAC-signed, points to one known file and expires after 6 hours. This removes storage costs
  and means posting only works on the deployed HTTPS app, because Meta cannot reach localhost.
- **Background work is a Postgres table.** Jobs are claimed with `FOR UPDATE SKIP LOCKED`, so
  two runners can never take the same job. Failures retry with exponential backoff. A job that
  is waiting on Meta (for example, a video still processing) defers itself without using up a
  retry.
- **One publication per file per account.** Instagram and Facebook succeed, fail and retry
  independently. A failed Instagram post never blocks the Facebook one.
- **Preview mode.** Without Supabase credentials the app runs on clearly badged sample data, so
  the UI can be developed without any accounts. With credentials it runs in live mode.

### Background jobs

| Job | When it runs | What it does |
|---|---|---|
| `drive.sync` | Every minute | Reads Drive's changes feed and picks up new, changed or removed files |
| `drive.scan` | After choosing a folder, or **Scan now** | Full scan of the watched folder |
| `drive.metadata` | When Drive hasn't finished processing a video | Re-reads the video's metadata with backoff |
| `publish.plan` | Every minute | Turns new, checked files into scheduled posts or approval drafts |
| `publish.run` | Per post | Posts one file to one account; waits while Meta processes the upload |
| `system.ping` | **Queue test job** button | Confirms the database, queue and runner work end to end |

### Posting flow

- **Instagram:** create a media container (`video_url` for a Reel, `image_url` for a photo) →
  wait until it is `FINISHED` → `media_publish`. ReelFlow reads the account's 24-hour publishing
  limit before each post. At the limit, the post waits an hour and tries again.
- **Facebook Reels:** start a `video_reels` upload → Meta fetches the file → finish → wait until
  it is published.
- **Facebook photos:** `/{page}/photos` with the file's URL.

### File checks (from Drive metadata, no download)

| | Instagram | Facebook |
|---|---|---|
| Video (Reel) | 3 s–15 min, ≤ 300 MB, MP4/MOV, ≤ 1920 px wide | 3–90 s, ≥ 540×960, between 9:16 and 16:9 |
| Photo | JPEG only, ≤ 8 MB, 4:5 to 1.91:1, ≥ 320 px wide | JPEG/PNG/GIF/BMP/TIFF, ≤ 10 MB |

A file that fails one platform's checks still goes to the other.

---

## 3. Features in the dashboard

| Area | Status | What you can do |
|---|---|---|
| **Overview** | Live | KPIs, pipeline breakdown, publishing chart, approval queue, integration health, recent activity |
| **Reels Library** | Live | Connect Google Drive, choose the folder, see every file with thumbnail, eligibility per platform and status; approve, reject or retry |
| **Instagram Accounts / Facebook Pages** | Live | Connect through Facebook Login; turn **Post here** on or off per account |
| **Settings** | Live | Integration status, posting mode (automatic or ask first), **Pause posting**, minutes between posts, caption template and hashtags, job runner status |
| Product Websites | Phase 5 | Placeholder |
| Product Matching, AI Content Studio | Phase 6 | Placeholder |
| Scheduler | Phase 7 | Placeholder |
| Analytics | Phase 8 | Placeholder |

---

## 4. Technology

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions, Cache Components), React 19, TypeScript |
| UI | Tailwind CSS 4, Radix UI, lucide icons, sonner toasts |
| Database, auth, scheduler | Supabase: Postgres, Auth (email and password), pg_cron, Vault |
| Validation | zod |
| Hosting | Vercel Hobby, functions in Mumbai (`bom1`) next to the database |
| Tests | Vitest (unit and live), PGlite (in-memory Postgres for migration tests) |

### Code layout

| Path | Contents |
|---|---|
| `src/app/(dashboard)/` | Signed-in pages and their Server Actions |
| `src/app/api/` | Cron tick, OAuth callbacks (Google, Meta), signed media stream, Drive thumbnails |
| `src/lib/` | Pure logic and clients: env, auth, encryption, Drive rules, Meta Graph client, caption builder |
| `src/services/` | Database-backed operations: Drive sync, publishing queue, jobs runner and registry |
| `src/components/` | UI: shared shell, dashboard widgets, Reels table, social account controls |
| `supabase/migrations/` | Nine SQL migrations: schema, security, jobs, scheduler, Drive, publishing |
| `scripts/` | Local cron runner, database type generation |

---

## 5. Data model

Main tables (all with row-level security):

| Table | Holds |
|---|---|
| `reels` | One row per Drive file: type (video or photo), metadata, per-platform eligibility, status |
| `publications` | One row per file × account: status, schedule, Meta IDs, error |
| `social_accounts` | Connected Instagram accounts and Facebook Pages, with the **Post here** switch |
| `integration_connections` | Google and Meta connections; tokens encrypted |
| `jobs` | The background job queue |
| `app_settings` | Posting mode, pause, spacing, caption template, hashtags |
| `activity_log` | Append-only history shown on the Overview |
| `products`, `product_websites`, `product_candidates`, `generated_content`, `analytics_snapshots` | Ready for Phases 5–8 |

**Reel status:** uploaded → processing → product identified → content generated →
awaiting approval → scheduled → publishing → published (or failed / rejected).

**Publication status:** draft → scheduled → publishing → published (or failed / cancelled).

---

## 6. Security

Each layer checks access again rather than trusting the one before it:

1. **Proxy:** every page needs a verified session from an allowlisted email (`ADMIN_EMAILS`).
2. **Data access layer:** every data function and Server Action calls `requireAdmin()` again.
3. **Postgres row-level security** on every table. Signed-in users cannot read token columns at
   all; only the server can. `jobs` and `oauth_states` are server-only. The activity log is
   append-only.
4. **Secrets:** OAuth tokens are encrypted at rest with AES-256-GCM. Every Meta call carries an
   `appsecret_proof`. Tokens, `SUPABASE_SECRET_KEY` and `CRON_SECRET` never reach the browser.
   The cron endpoint compares its bearer token in constant time.
5. **OAuth:** PKCE and single-use state for Google; single-use state for Meta.
6. **Headers:** framing blocked, no MIME sniffing, strict referrer policy, camera, microphone and
   geolocation disabled.

`.env*` files and local Supabase state are excluded from git and from Vercel uploads.

---

## 7. Testing

| Command | What it proves |
|---|---|
| `npm test` | Unit tests: Drive file rules, sync planner, folder links, encryption, Drive client, Meta Graph client, publishing planner and captions |
| `npm run test:db` | Applies every migration to an in-memory Postgres and runs 44 security and queue tests |
| `npm run test:live` | Drive sync and the full publishing flow against the real Supabase project, with fake Drive and Meta APIs; cleans up after itself |
| `npm run lint` · `npm run typecheck` | ESLint and TypeScript |

The first real Instagram or Facebook post is the final end-to-end check. It needs the deployed
app and the user's own Meta app.

---

## 8. Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js foundation, dashboard UI, placeholders | ✅ Done |
| 2 | Supabase schema and security, admin sign-in, job queue with pg_cron, live Overview and Settings | ✅ Done |
| 3 | Google Drive connection, folder watching, file checks, Reels Library | ✅ Done |
| 4 | Meta connection, Instagram and Facebook posting for Reels and photos, auto-post or approval, Vercel deploy | ✅ Done |
| 5 | Product websites: extraction adapters (Shopify, WooCommerce, JSON-LD, sitemap, CSS), robots.txt, live search with cache | ⏳ Next |
| 6 | AI product identification and Content Studio (Gemini free tier, OpenAI optional) | |
| 7 | Scheduler calendar, edit or cancel posts, per-platform retries | |
| 8 | Analytics from Meta insights, webhooks, app-level rate limiting | |

---

## 9. What's needed to go live

Outside the code, these steps are still to do (details in the README):

1. **Google OAuth client** for Drive: Google Cloud project, Drive API, published consent
   screen, client ID and secret.
2. **Meta app** (Business type) with Facebook Login for Business. The Instagram account must be
   a Professional account linked to the Facebook Page.
3. **Vercel:** `npx vercel login`, deploy, add environment variables, add the production
   redirect URLs to Google, Meta and Supabase.
4. **Turn on the production scheduler:** create the two Vault secrets in Supabase
   (`reelflow_app_url`, `reelflow_cron_secret`).

---

## 10. Known limitations

- Posting needs the deployed HTTPS app; from localhost, posts fail with a message saying so.
- Captions come from the Settings template until Phase 6. Per-post caption editing comes in
  Phase 7.
- Instagram accepts only JPEG photos through the API, so HEIC and PNG photos go to Facebook
  only.
- No carousels, Stories or Reel cover selection yet.
- One watched folder, top level only (no subfolders).
- Vercel Hobby is for non-commercial use. Move to Pro when ReelFlow is used commercially.
- `ADMIN_EMAILS` is a temporary way to manage admins.
