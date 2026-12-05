# ReelFlow AI

Internal admin dashboard that automates Instagram and Facebook publishing:
new videos and photos in a Google Drive folder → product identified on **your** configured
websites → AI captions and hashtags → approval (optional) → published through the
**official Meta Graph API**.

> **Status: Phase 4 complete — automatic posting to Instagram & Facebook.**
> Drop a video or photo into the Drive folder: it's checked against Meta's specs and posted
> (or held for approval — your choice in Settings → Publishing) with a caption from your template.
> Without Supabase credentials the app runs in **preview mode**: sample data, clearly
> badged, nothing saved, development only. With credentials it runs in **live mode**:
> sign-in required and real data. Google Drive needs its own OAuth client (see below).

📄 **Project overview** (what it does, architecture, data model, security, roadmap):
[`docs/PROJECT_OVERVIEW.md`](./docs/PROJECT_OVERVIEW.md)

---

## Quick start (local)

Requirements: **Node.js 20.9+** (developed on Node 24) and npm.

```bash
cd reelflow-ai
npm install
npm run dev            # http://localhost:3000 → /dashboard
```

That's preview mode. To go live, follow **[Supabase setup](#supabase-setup-phase-2)** below.

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run jobs:dev` | Local job runner: calls `/api/cron/tick` every minute (run beside `dev`) |
| `npm run build` / `npm start` | Production build / serve it |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | Unit tests (Vitest): Reels validation rules, sync planner, encryption, Drive client |
| `npm run test:live` | Drive sync against your real Supabase project with a fake Drive (cleans up after itself) |
| `npm run test:db` | Applies all migrations to an in-memory Postgres and runs 44 security/queue tests (no Docker or account needed) |
| `npm run db:link` · `npm run db:push` | Link your Supabase project · apply migrations to it |
| `npm run db:types` | Regenerate `src/types/database.ts` from the linked project |

---

## Supabase setup (Phase 2)

Everything here is on the **free plan**. It takes about 10 minutes.

### 1. Create the project
[supabase.com](https://supabase.com) → **New project**. Pick a region close to you and save
the database password somewhere safe.

### 2. Fill in `.env.local`
```powershell
Copy-Item .env.example .env.local      # macOS/Linux: cp .env.example .env.local
```
| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → Data API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | Project Settings → API Keys → Secret key (`sb_secret_…`). **Server-only.** |
| `ADMIN_EMAILS` | Your email (comma-separate several admins) |
| `CRON_SECRET` | Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

### 3. Apply the database migrations
```bash
npx supabase login                         # opens the browser once
npm run db:link -- --project-ref <ref>     # <ref> is in your project URL: https://<ref>.supabase.co
npm run db:push                            # applies supabase/migrations/*
```
Alternative: paste each file in `supabase/migrations/`, in order, into the Supabase **SQL Editor**.

### 4. Create your admin login
The app has no public sign-up.
- **Authentication → Users → Add user → Create new user**: use an email from `ADMIN_EMAILS`,
  set a strong password, and tick **Auto Confirm User**.
- **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up".
- Optional: **Authentication → Policies (Passwords)**: set minimum length 12.

### Forgotten password / setting a password without the dashboard
An admin account can also be created with no password. Generate a one-time link with the
secret key (`supabase.auth.admin.generateLink({ type: "recovery", email })`) and open
`/auth/confirm?token_hash=<hashed_token>&type=recovery`. It signs the user in once and opens
**/set-password**. Links are single use and expire after 1 hour.

### 5. Run it
```bash
npm run dev          # terminal 1
npm run jobs:dev     # terminal 2 — local stand-in for pg_cron
```
Sign in at http://localhost:3000/login. In **Settings → Job runner**, click **Queue test job**.
Within a minute it shows *completed*, and "Test job completed" appears in Recent activity on
the Overview. That confirms database, auth, queue and runner end to end.

### 6. Production scheduler
Covered in **Deploy to Vercel** below: Supabase `pg_cron` calls the deployed app every minute
once two Vault secrets exist. Until then the cron job does nothing, which is safe.

---

## Google Drive setup (Phase 3)

Free. Takes about 10 minutes. Use the Google account that can see your Reels folder.

1. **Create a Google Cloud project:** [console.cloud.google.com](https://console.cloud.google.com) → project picker → **New project** (for example `ReelFlow`).
2. **Enable the Drive API:** APIs & Services → Library → **Google Drive API** → Enable.
3. **Consent screen:** open **Google Auth Platform**.
   - *Branding:* app name `ReelFlow`, your email as support and developer contact.
   - *Audience:* **External**. Under *Test users*, add your Google account.
   - Then press **Publish app** so it's *In production*. In *Testing* mode Google expires the
     connection every **7 days**. Unverified is fine for your own use: Google shows a
     "hasn't verified this app" screen; choose **Advanced → Go to ReelFlow**.
4. **OAuth client:** Google Auth Platform → **Clients → Create client** → *Web application*.
   Authorized redirect URIs: `http://localhost:3000/api/integrations/google/callback` and,
   once deployed, `https://<your-app>.vercel.app/api/integrations/google/callback`.
5. **Add to `.env.local`**, then restart `npm run dev`:
   ```
   GOOGLE_CLIENT_ID=…apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-…
   ```
   `TOKEN_ENCRYPTION_KEY` must also be set (32 random bytes, base64). **Don't change it
   later**: stored Google and Meta tokens become unreadable and must be reconnected.
6. **Connect:** Reels Library → **Connect Google Drive** → pick the account → allow
   *See and download your Google Drive files* (read-only) → paste your folder link.

ReelFlow then scans the folder, adds every video and photo directly inside it, and checks for
new ones every minute through the Drive changes feed. Each file is checked against Meta's specs:

| | Instagram | Facebook |
|---|---|---|
| Video (Reel) | 3 s–15 min, ≤ 300 MB, MP4/MOV, ≤ 1920 px wide | 3–90 s, ≥ 540×960, between 9:16 and 16:9 |
| Photo | **JPEG only**, ≤ 8 MB, 4:5 to 1.91:1, ≥ 320 px wide | JPEG/PNG/GIF/BMP/TIFF, ≤ 10 MB |

A file that fails one platform's checks still goes to the other. Frame rate and codecs aren't in
Drive's metadata; Meta checks them on upload. Files trashed, deleted or moved out of the folder
are marked *Not in folder*. **Tip:** phone photos are often HEIC — Instagram's API won't take
them; export as JPEG.

---

## Meta setup — Instagram & Facebook (Phase 4)

Free. About 15 minutes. You need: a **Facebook Page** you manage, and an **Instagram
professional account** (Business or Creator) **linked to that Page**.

1. **Create the app:** [developers.facebook.com/apps](https://developers.facebook.com/apps) →
   **Create app** → use case **Other** → type **Business** → name it `ReelFlow`.
2. **Add Facebook Login for Business** (App dashboard → *Add product*). In its **Settings**:
   - *Valid OAuth Redirect URIs*: `http://localhost:3000/api/integrations/meta/callback` and
     `https://<your-app>.vercel.app/api/integrations/meta/callback`.
   - Optional but recommended: **Configurations → Create** a configuration of type *User access
     token* with these permissions, and put its ID in `META_LOGIN_CONFIG_ID`:
     `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`,
     `instagram_content_publish`, `instagram_manage_insights` (for best-time posting),
     `business_management`. Without a configuration ReelFlow
     requests the same permissions directly.
3. **Keep the app in Development mode** for your own accounts. You're its admin, so no App Review
   is needed to post to your own Page and Instagram. Meta's docs are unclear on whether posts from
   a Development-mode app are visible to everyone — after your first post, check it from another
   account. If it's hidden, switch the app to **Live** (needs a privacy-policy URL).
4. **Credentials:** App settings → Basic → copy **App ID** and **App secret** into `.env.local`
   (and into Vercel, below):
   ```
   META_APP_ID=…
   META_APP_SECRET=…
   META_GRAPH_API_VERSION=v27.0
   ```
5. **Connect:** Instagram Accounts → **Connect with Facebook** → choose your Page *and* its
   Instagram account → allow everything. Both appear with a **Post here** switch.

How posting works (all official Graph API, v27.0):
- **Instagram:** create a container (`video_url` for a Reel, `image_url` for a photo) → wait
  until it's `FINISHED` → `media_publish`. The 24-hour publishing limit is read from
  `content_publishing_limit` before each post; at the limit, posts wait an hour and retry.
- **Facebook Reels:** `video_reels` start → hosted upload (Meta fetches the file) → finish →
  wait for `published`. **Facebook photos:** `/{page}/photos` with `url`.
- Meta downloads each file from `/api/media/<signed link>`: an HMAC-signed, 6-hour link to one
  known file, streamed from Drive (nothing stored). **So posting only works on the deployed
  HTTPS app** — Meta can't reach localhost. Connecting accounts works locally.
- Page tokens are stored encrypted (AES-256-GCM) and every Graph call carries an
  `appsecret_proof`. Tokens never reach the browser.

Settings → **Publishing**: *Post automatically* or *Ask me first*, **Pause posting**, *Post when
followers are most online*, minutes between posts (default 30), brand notes for the AI, brand
hashtags, and a fallback caption template (`{title}` = file name as words).

---

## AI captions & reach

**Captions (free Gemini key):** [aistudio.google.com](https://aistudio.google.com) → *Get API key*
→ add `GEMINI_API_KEY` to `.env.local` and Vercel. For every new file, Gemini **watches the
video** (or looks at the photo) — not just the file name — and writes, in English:
- an attention-grabbing first line (≤ 110 characters, the part shown before "more"),
- 1–3 short lines with 1–2 searchable keywords (Instagram search reads captions),
- a call to action chosen per clip: shop ("Tap the link in bio") when a product is the focus,
  otherwise engagement (a question, "Save this", "Send this to…"),
- 3–5 specific hashtags (no #fyp/#viral spam) plus your brand hashtags,
- a separate, warmer Facebook version with fewer hashtags,
- the best **cover frame** for the Reel (sent to Instagram as `thumb_offset`).

It's told never to invent prices, offers or claims. Add your brand name, tone and rules under
Settings → *Brand notes*. Videos up to 120 MB are uploaded to Gemini's free Files API (deleted
after 48 h; ReelFlow deletes them right after captioning); bigger ones are captioned from a still.
Models: `gemini-3.8-flash`, falling back to `gemini-3.5-flash-lite` when busy (both free,
checked 2026-12-03). If AI fails, the template is used, so posting is never blocked. The free tier
lets Google use the content to improve its products.

**When posts go out:** once a day ReelFlow reads Instagram's *online followers* insight (last 7
days) and schedules posts in the 3–6 hours your followers are most active; Facebook follows the
same hours. Until there's data (Instagram needs **100+ followers**, and `instagram_manage_insights`
must be granted) it uses prime time: 12–2 pm and 7–10 pm in your Settings timezone. Meta doesn't
document the timezone of those hours; ReelFlow treats them as US Pacific time.

**Other reach settings:** Reels are shared to the main feed as well as the Reels tab
(`share_to_feed`); posts are spaced so followers aren't flooded; HEIC photos go to Facebook only.

---

## Deploy to Vercel (free)

Meta needs a public HTTPS address to download files, and pg_cron needs one to run the job runner,
so deploy once you've tested locally.

1. **Log in** (in your own terminal — it opens a browser): `npx vercel login`
2. **Link & deploy a preview:** in this folder run `npx vercel` (accept the defaults; framework
   Next.js). `vercel.json` pins functions to Mumbai (`bom1`), next to the database.
   `.vercelignore` keeps `.env*` and local Supabase state out of the upload.
3. **Environment variables** (Vercel → Project → Settings → Environment Variables, *Production*):
   every non-empty value from `.env.local` **except** `SUPABASE_DB_PASSWORD` (only needed for
   CLI migrations), with `NEXT_PUBLIC_APP_URL=https://<your-app>.vercel.app`.
   Use the **same** `TOKEN_ENCRYPTION_KEY` and `CRON_SECRET` as locally.
4. **Production deploy:** `npx vercel --prod`.
5. **Redirect URIs:** add the `https://<your-app>.vercel.app/...` callbacks to Google (step 4
   above) and Meta (step 2 above). Supabase → Authentication → URL Configuration: set
   *Site URL* to the Vercel URL and add `https://<your-app>.vercel.app/**` to *Redirect URLs*.
6. **Turn on the scheduler** (Supabase SQL Editor, once):
   ```sql
   select vault.create_secret('https://<your-app>.vercel.app', 'reelflow_app_url');
   select vault.create_secret('<same value as CRON_SECRET>', 'reelflow_cron_secret');
   ```
   Within a minute Settings → Job runner shows *Running*. Stop `npm run jobs:dev` locally so two
   runners don't share the queue (it's safe — jobs are claimed with `SKIP LOCKED` — but wasteful).
7. **Reconnect on the live site:** sign in at the Vercel URL, connect Google Drive (Reels
   Library) and Meta (Instagram Accounts). Connections are stored in the database, so ones made
   locally also carry over if the Vercel URL matches what you connected with — reconnect if not.

Hobby plan notes: non-commercial use only (move to Pro when ReelFlow is used commercially);
functions run up to 300 s, enough to stream a 300 MB Reel to Meta; 100 GB/month transfer.

---

## Architecture (free tier)

```
Google Drive ──stream──▶ Next.js API (Vercel) ──stream──▶ Meta Graph API
                              │   ▲                     (Instagram + Facebook Reels)
                              ▼   │ every minute
                     Supabase Postgres ── pg_cron → /api/cron/tick
                     (data, auth, jobs table)
```

| Concern | Choice | Why |
|---|---|---|
| Video storage | **None.** Drive → server → Meta, streamed | Videos are already ready to post. Meta accepts uploaded bytes. |
| Background jobs | `jobs` table + `claim_jobs()` (`FOR UPDATE SKIP LOCKED`), triggered by **pg_cron** each minute | Persistent, retryable (exponential backoff), deduplicated, with no worker server to host. |
| Auth | Supabase email + password, `ADMIN_EMAILS` allowlist | Admins are created in the dashboard; there is no public sign-up. |
| AI | **Gemini free tier** (OpenAI optional) | Free; reads video directly, so no ffmpeg. |
| Publishing | One `publications` row per Reel × account | Platforms succeed, fail and retry independently; a unique index blocks duplicates. |

### Security model (defence in depth)
1. **Proxy** (`src/proxy.ts`): every page requires a verified session (`getClaims()` checks
   the JWT) from an allowlisted email. Otherwise it redirects to `/login`.
2. **Data access layer** (`src/lib/auth.ts`): every data function and Server Action calls
   `requireAdmin()` again. It doesn't rely on the proxy alone.
3. **Postgres RLS**: every table has RLS. Policies call `private.is_admin()`, which is synced from
   `ADMIN_EMAILS` at sign-in and revoked by the job runner within a minute of removal.
   - Token columns (`encrypted_access_token`, `encrypted_refresh_token`) are **not readable**
     by signed-in users at all (column grants). Only the server's service role can read them.
   - `jobs` and `oauth_states` are service-role only. `activity_log` is append-only.
4. **Secrets**: `SUPABASE_SECRET_KEY` and `CRON_SECRET` never reach the browser. The cron
   endpoint compares the bearer token in constant time.

`npm run test:db` proves points 3 and 4 against the real migration SQL.

### Database (supabase/migrations)
| Migration | Contents |
|---|---|
| `…001_core_schema` | Enums; `users`, `app_settings`, `product_websites`, `products`, `reels`, `product_candidates`, `generated_content`, `social_accounts`, `integration_connections`, `publications`, `analytics_snapshots`, `activity_log`, `oauth_states`. Foreign keys, checks, indexes (incl. trigram product search), `updated_at` triggers. |
| `…002_security` | auth → users mirror, `is_admin()`, RLS policies, column-level grants |
| `…003_jobs` | `jobs` + `enqueue_job` / `claim_jobs` / `complete_job` / `fail_job` |
| `…004_dashboard` | `get_overview_stats()`: Overview in one round trip, RLS-aware |
| `…005_scheduler` | pg_cron tick via Vault secrets + daily cleanup (stays inside 500 MB) |
| `…006_advisor_fixes` | Moves the RLS gate to `private.is_admin()` (not callable through the REST API); composite FK index |
| `…007_drive` | `reels.validation` (per-platform eligibility) and `reels.drive_removed_at` |
| `…008_publishing` | Photos (`reels.media_kind`), `rejected` status, posting mode/pause/caption template/hashtags in `app_settings`, per-account `publishing_enabled` |
| `…009_publish_queue` | `defer_job()` (wait on Meta without using a retry), `post_spacing_minutes` |
| `…010_ai_captions_best_time` | Caption summary/cover/product flag, brand notes, best-time switch, per-account audience hours |

Changes from the original brief: `scheduled_posts` and `published_posts` are merged into
**`publications`** so the two platforms are independent. `reels.video_storage_path` is dropped
because videos aren't stored. Product match confidence lives on `reels` / `product_candidates`.

---

## Project structure

```
reelflow-ai/
├── src/
│   ├── app/
│   │   ├── (dashboard)/              # Protected area: sidebar + top bar
│   │   │   ├── dashboard/            # Overview (live or preview)
│   │   │   ├── settings/             # Integrations, automation form, job runner, actions.ts
│   │   │   └── reels, websites, …    # Placeholders for later phases
│   │   ├── api/cron/tick/route.ts    # Job runner endpoint (CRON_SECRET)
│   │   ├── api/integrations/google/  # OAuth connect + callback (PKCE, single-use state)
│   │   ├── api/drive/thumbnail/      # Auth-gated thumbnail proxy (known Reels only)
│   │   └── login/                    # Sign-in page + server actions
│   ├── components/{ui,shared,dashboard}/
│   ├── config/navigation.ts          # Modules, phases, navigation
│   ├── lib/
│   │   ├── env.ts                    # Env access + data mode (live / preview)
│   │   ├── auth.ts                   # getCurrentAdmin / requireAdmin (DAL)
│   │   ├── supabase/{server,admin,proxy}.ts
│   │   ├── crypto.ts                 # AES-256-GCM for stored OAuth tokens
│   │   ├── google/{oauth,drive}.ts   # Google OAuth + minimal Drive v3 client (fetch only)
│   │   ├── drive/                    # Pure logic: validation rules, sync planner, link parsing
│   │   └── integrations.ts, time.ts, utils.ts
│   ├── services/
│   │   ├── overview.ts, settings.ts, activity.ts, reels.ts
│   │   ├── drive/{connection,sync}.ts          # Token refresh, full scan + changes sync
│   │   └── jobs/{registry,runner,enqueue}.ts   # Add new job types in registry.ts
│   ├── mocks/                        # ⚠️ Preview-mode sample data only
│   ├── proxy.ts                      # Route protection + session refresh
│   └── types/{domain,database,overview}.ts
├── supabase/
│   ├── config.jsonc                  # Local CLI config (sign-up disabled)
│   ├── migrations/
│   └── tests/migrations.test.mjs
└── scripts/dev-cron.mjs              # npm run jobs:dev
```

### Adding a background job (later phases)
Add an entry to `JOBS` in `src/services/jobs/registry.ts` (zod schema + handler), then call
`enqueueJob("type", payload, { dedupeKey })` from server code. The runner handles locking,
timeouts, retries with backoff, and logging permanent failures to the activity log.

---

## Environment variables

See [`.env.example`](./.env.example). `.env*` files are git-ignored (except the example).
Settings → *Integrations* shows which are missing, by name only.

| Phase | Variables |
|---|---|
| 2 | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `ADMIN_EMAILS`, `CRON_SECRET` |
| 3 | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `TOKEN_ENCRYPTION_KEY` |
| 4 | `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_API_VERSION`, optional `META_LOGIN_CONFIG_ID` |
| 4 | `GEMINI_API_KEY`, optional `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` (AI captions) |
| 6 | `AI_PROVIDER` (OpenAI is planned, not wired up yet) |
| 8 | `META_WEBHOOK_VERIFY_TOKEN` |

---

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Next.js + Tailwind foundation, dashboard UI, placeholders | ✅ Done |
| 2 | Supabase schema + RLS, admin sign-in, job queue + pg_cron tick, live Overview & Settings | ✅ Done |
| 3 | Google Drive OAuth, folder watch (Changes API), Reels validation, Reels Library | ✅ Done |
| 4 | Meta OAuth, Instagram + Facebook Reels & photo publishing (streamed from Drive), auto-post / approval, AI captions (Gemini watches each file), best-time posting, Vercel deploy | ✅ Done |
| 5 | Product websites + extraction adapters, robots.txt, live search + cache | ⏳ Next |
| 6 | AI product identification + Content Studio (edit/regenerate captions) | |
| 7 | Scheduler calendar, edit/cancel, per-platform retries | |
| 8 | Analytics, webhooks, rate limiting, deployment guide | |

---

## Design tokens

- Dark sidebar (`slate-950`), light content (`slate-50`), indigo accent.
- Chart colours follow the platform: Facebook `#257de0`, Instagram `#ee7fac` (colour-vision
  validated). The chart has a legend, tooltips and a table view.
- Status is always **icon + label**. Unavailable metrics render as **"—"**, never `0`.

## Known limitations (Phase 4)

- **Real Meta and Google round trips need your apps.** Everything after sign-in — planning,
  the Instagram container/publish flow, Facebook Reels and photos, approval, reject, spacing,
  status roll-up — is tested against the real database with a fake Graph API
  (`npm run test:live`). The first real post is the final check.
- **Posting needs the deployed app** (Meta must download files over public HTTPS). From
  localhost, posts fail with a message saying so.
- No per-post caption editing or "regenerate" yet (Phase 6 Content Studio); in *Ask me first*
  mode you see the AI caption before approving.
- The AI caption → Gemini round trip and the Instagram insights call can only be tried with your
  keys; the code around them is tested with fakes (`npm test`, `npm run test:live`).
- Best-time hours assume Meta reports `online_followers` in US Pacific time (undocumented).
- Instagram photos must be JPEG (Meta's rule); HEIC/PNG photos go to Facebook only.
- No carousels, Stories, or cover-image selection for Reels yet.
- One watched folder, direct children only (no subfolders).
- Login brute-force protection relies on Supabase Auth's built-in rate limits. App-level rate
  limiting is added in Phase 8.
