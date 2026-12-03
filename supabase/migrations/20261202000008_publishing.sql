-- ReelFlow AI — Phase 4: Meta publishing.
-- * Photos as well as videos (reels.media_kind).
-- * Automatic posting with an approval switch, a global pause and a caption
--   template + default hashtags (until AI captions arrive in Phase 6).
-- * Per-account "post here" switch.
-- * 'rejected' Reel status for items an admin declines.

-- ── Photos ──────────────────────────────────────────────────────────────────
alter table public.reels drop constraint reels_mime_type_check;
alter table public.reels
  add column media_kind text not null default 'video'
    check (media_kind in ('video', 'image')),
  add constraint reels_mime_matches_kind check (
    (media_kind = 'video' and mime_type like 'video/%')
    or (media_kind = 'image' and mime_type like 'image/%')
  );

-- ── Statuses ────────────────────────────────────────────────────────────────
alter type public.reel_status add value if not exists 'rejected';

-- ── Posting settings ────────────────────────────────────────────────────────
alter table public.app_settings
  add column publishing_paused boolean not null default false,
  add column caption_template text not null default '{title}'
    check (char_length(caption_template) between 1 and 2000),
  add column default_hashtags text[] not null default '{}'
    check (cardinality(default_hashtags) <= 30);

comment on column public.app_settings.require_approval is
  'false = post automatically once a video/photo passes the platform checks';

-- The user chose automatic posting (2026-12-02); approval stays one switch away.
update public.app_settings set require_approval = false;
alter table public.app_settings alter column require_approval set default false;

grant update (publishing_paused, caption_template, default_hashtags)
  on public.app_settings to authenticated;

-- ── Accounts ────────────────────────────────────────────────────────────────
alter table public.social_accounts
  add column publishing_enabled boolean not null default false;
grant select (publishing_enabled) on public.social_accounts to authenticated;

-- ── Publications ────────────────────────────────────────────────────────────
create index publications_in_flight_idx on public.publications (reel_id)
  where status in ('publishing', 'scheduled');
