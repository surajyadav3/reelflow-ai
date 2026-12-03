-- ============================================================================
-- ReelFlow AI — core schema
-- Enums, tables, constraints, indexes and updated_at triggers.
-- Security (RLS, grants) lives in 20261202000002_security.sql.
-- ============================================================================

create extension if not exists pg_trgm with schema extensions;

-- ── Enums ───────────────────────────────────────────────────────────────────
-- Keep in sync with src/types/domain.ts.

create type public.reel_status as enum (
  'uploaded',
  'processing',
  'product_identified',
  'content_generated',
  'awaiting_approval',
  'scheduled',
  'publishing',
  'published',
  'failed'
);

create type public.platform as enum ('instagram', 'facebook');

create type public.publication_status as enum (
  'draft',
  'scheduled',
  'publishing',
  'published',
  'failed',
  'cancelled'
);

create type public.connection_status as enum ('connected', 'expired', 'revoked', 'error');

-- How the product for a Reel was determined.
create type public.product_source as enum ('filename', 'ai', 'manual');

create type public.extraction_method as enum (
  'auto',
  'shopify',
  'woocommerce',
  'json_ld',
  'sitemap',
  'css_selectors'
);

create type public.activity_level as enum ('info', 'success', 'warning', 'error');

-- ── Helpers ─────────────────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── users ───────────────────────────────────────────────────────────────────
-- Mirror of auth.users. is_admin is synced from the ADMIN_EMAILS allowlist on
-- every successful sign-in.

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── app_settings (singleton) ────────────────────────────────────────────────

create table public.app_settings (
  id boolean primary key default true check (id),
  -- Approval is mandatory for now; the column exists so it can be relaxed later.
  require_approval boolean not null default true,
  match_confidence_threshold numeric(3, 2) not null default 0.75
    check (match_confidence_threshold between 0 and 1),
  default_platforms public.platform[] not null default '{instagram,facebook}'
    check (cardinality(default_platforms) between 1 and 2),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  -- Written by the job runner on every tick (health indicator).
  last_tick_at timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.app_settings default values;

-- ── product_websites ────────────────────────────────────────────────────────

create table public.product_websites (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  base_url text not null unique check (base_url ~ '^https?://[^\s/$.?#].[^\s]*$'),
  is_active boolean not null default true,
  extraction_method public.extraction_method not null default 'auto',
  -- Adapter-specific settings (selectors, search URL template, rate limits).
  extraction_config jsonb not null default '{}'::jsonb
    check (jsonb_typeof(extraction_config) = 'object'),
  last_checked_at timestamptz,
  last_success_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── products ────────────────────────────────────────────────────────────────
-- Products found on configured websites (cache of real pages — never invented).

create table public.products (
  id uuid primary key default gen_random_uuid(),
  website_id uuid not null references public.product_websites (id) on delete cascade,
  product_name text not null check (char_length(product_name) between 1 and 500),
  brand text,
  category text,
  description text,
  price numeric(12, 2) check (price >= 0),
  currency char(3) check (currency ~ '^[A-Z]{3}$'),
  image_url text check (image_url ~ '^https?://'),
  product_url text not null check (product_url ~ '^https?://'),
  external_id text,
  extracted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (website_id, product_url)
);

create index products_name_trgm_idx
  on public.products using gin (product_name extensions.gin_trgm_ops);

-- ── reels ───────────────────────────────────────────────────────────────────
-- One row per Drive video. The video itself is never stored: it is streamed
-- from Drive to Meta at publish time.

create table public.reels (
  id uuid primary key default gen_random_uuid(),
  drive_file_id text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 500),
  mime_type text not null check (mime_type like 'video/%'),
  size_bytes bigint check (size_bytes >= 0),
  duration_ms integer check (duration_ms >= 0),
  width integer check (width > 0),
  height integer check (height > 0),
  drive_created_at timestamptz,
  status public.reel_status not null default 'uploaded',
  -- Human-readable reason for the current status (e.g. failure details).
  status_detail text,
  product_id uuid references public.products (id) on delete set null,
  product_confidence numeric(4, 3) check (product_confidence between 0 and 1),
  product_source public.product_source,
  manual_product_name text check (char_length(manual_product_name) <= 300),
  -- Structured output from the AI identification step.
  ai_identification jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reels_status_idx on public.reels (status);
create index reels_created_at_idx on public.reels (created_at desc);
create index reels_product_id_idx on public.reels (product_id);

-- ── product_candidates ──────────────────────────────────────────────────────

create table public.product_candidates (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.reels (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  score numeric(4, 3) not null check (score between 0 and 1),
  reason text,
  created_at timestamptz not null default now(),
  unique (reel_id, product_id)
);

create index product_candidates_product_id_idx on public.product_candidates (product_id);

-- ── generated_content ───────────────────────────────────────────────────────

create table public.generated_content (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.reels (id) on delete cascade,
  version integer not null check (version >= 1),
  instagram_caption text check (char_length(instagram_caption) <= 2200),
  facebook_caption text,
  hook text,
  cta text,
  -- Instagram allows at most 30 hashtags per post.
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 30),
  product_url text check (product_url ~ '^https?://'),
  tone text,
  model text,
  is_selected boolean not null default false,
  created_at timestamptz not null default now(),
  unique (reel_id, version)
);

-- At most one selected version per Reel.
create unique index generated_content_one_selected_idx
  on public.generated_content (reel_id) where is_selected;

-- ── social_accounts ─────────────────────────────────────────────────────────
-- Instagram professional accounts and Facebook Pages. Tokens are AES-256-GCM
-- encrypted by the app before they reach the database and are not readable by
-- the `authenticated` role (see column grants in the security migration).

create table public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  platform public.platform not null,
  -- Instagram user ID or Facebook Page ID.
  account_id text not null,
  account_name text not null,
  username text,
  profile_picture_url text,
  -- For Instagram accounts: the Facebook Page they are linked to.
  linked_page_id text,
  encrypted_access_token text,
  token_expires_at timestamptz,
  scopes text[] not null default '{}',
  connection_status public.connection_status not null default 'connected',
  last_error text,
  connected_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, account_id),
  -- Target for the (social_account_id, platform) foreign key on publications.
  unique (id, platform)
);

-- ── integration_connections ─────────────────────────────────────────────────
-- Non-Meta integrations (Google Drive). Same token-protection rules.

create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  provider text not null unique check (provider in ('google_drive')),
  account_email text,
  encrypted_refresh_token text,
  scopes text[] not null default '{}',
  -- e.g. { "folder_id": "...", "folder_name": "...", "changes_page_token": "..." }
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  connection_status public.connection_status not null default 'connected',
  last_synced_at timestamptz,
  last_error text,
  connected_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── publications ────────────────────────────────────────────────────────────
-- One Reel → one account. Replaces separate scheduled/published tables so each
-- platform succeeds, fails and retries independently.

create table public.publications (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.reels (id) on delete cascade,
  social_account_id uuid not null,
  platform public.platform not null,
  status public.publication_status not null default 'draft',
  caption text,
  scheduled_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 10),
  next_attempt_at timestamptz,
  last_error text,
  -- In-flight Meta upload: Instagram container ID or Facebook video ID.
  remote_container_id text,
  media_id text,
  permalink text,
  published_at timestamptz,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The platform must match the account's platform.
  foreign key (social_account_id, platform)
    references public.social_accounts (id, platform) on delete restrict,
  constraint publications_instagram_caption_length
    check (platform <> 'instagram' or char_length(caption) <= 2200),
  constraint publications_scheduled_has_time
    check (status <> 'scheduled' or scheduled_at is not null),
  constraint publications_published_has_media
    check (status <> 'published' or (media_id is not null and published_at is not null))
);

-- Duplicate-publish guard: one live publication per Reel per account.
create unique index publications_one_per_account_idx
  on public.publications (reel_id, social_account_id) where status <> 'cancelled';
create index publications_due_idx
  on public.publications (scheduled_at) where status = 'scheduled';
create index publications_status_idx on public.publications (status);
create index publications_social_account_id_idx on public.publications (social_account_id);
create index publications_published_at_idx
  on public.publications (published_at) where status = 'published';

-- ── analytics_snapshots ─────────────────────────────────────────────────────
-- NULL means "not available from the API", which is different from 0.

create table public.analytics_snapshots (
  id bigint generated always as identity primary key,
  publication_id uuid not null references public.publications (id) on delete cascade,
  views bigint check (views >= 0),
  reach bigint check (reach >= 0),
  likes bigint check (likes >= 0),
  comments bigint check (comments >= 0),
  shares bigint check (shares >= 0),
  saves bigint check (saves >= 0),
  raw jsonb,
  recorded_at timestamptz not null default now()
);

create index analytics_snapshots_publication_idx
  on public.analytics_snapshots (publication_id, recorded_at desc);

-- ── activity_log ────────────────────────────────────────────────────────────

create table public.activity_log (
  id bigint generated always as identity primary key,
  level public.activity_level not null default 'info',
  -- Dotted event name, e.g. drive.detected, publish.failed
  event text not null check (event ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  message text not null check (char_length(message) <= 1000),
  reel_id uuid references public.reels (id) on delete set null,
  publication_id uuid references public.publications (id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index activity_log_created_at_idx on public.activity_log (created_at desc);
create index activity_log_reel_id_idx on public.activity_log (reel_id) where reel_id is not null;
create index activity_log_publication_id_idx
  on public.activity_log (publication_id) where publication_id is not null;

-- ── oauth_states ────────────────────────────────────────────────────────────
-- Short-lived OAuth state (hashed) + PKCE verifier. Service role only.

create table public.oauth_states (
  state_hash text primary key,
  provider text not null check (provider in ('google_drive', 'meta')),
  user_id uuid not null references public.users (id) on delete cascade,
  code_verifier text,
  redirect_to text check (redirect_to ~ '^/[^/]'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes'
);

create index oauth_states_expires_at_idx on public.oauth_states (expires_at);
create index oauth_states_user_id_idx on public.oauth_states (user_id);

-- ── Foreign-key indexes for audit columns ───────────────────────────────────

create index social_accounts_connected_by_idx on public.social_accounts (connected_by);
create index integration_connections_connected_by_idx
  on public.integration_connections (connected_by);
create index publications_created_by_idx on public.publications (created_by);

-- ── updated_at triggers ─────────────────────────────────────────────────────

create trigger set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.product_websites
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.products
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.reels
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.social_accounts
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.integration_connections
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.publications
  for each row execute function public.set_updated_at();
