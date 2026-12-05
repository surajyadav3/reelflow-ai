-- ReelFlow AI — AI captions (Gemini watches each video/photo) and best-time posting.

-- ── AI captions ─────────────────────────────────────────────────────────────
alter table public.generated_content
  add column summary text check (char_length(summary) <= 1000),
  add column is_product boolean,
  -- Frame Gemini picked as the Reel cover (Instagram thumb_offset).
  add column cover_offset_ms integer check (cover_offset_ms >= 0),
  add constraint generated_content_facebook_caption_length check (char_length(facebook_caption) <= 5000);

-- Optional brand notes the AI follows (brand name, niche, words to use/avoid).
alter table public.app_settings
  add column caption_guidelines text not null default ''
    check (char_length(caption_guidelines) <= 1000),
  -- Schedule posts into the hours followers are most online.
  add column best_time_posting boolean not null default true;
grant update (caption_guidelines, best_time_posting) on public.app_settings to authenticated;

-- ── Audience activity ───────────────────────────────────────────────────────
-- 24 weights (index = UTC hour) from Instagram's online_followers insight.
alter table public.social_accounts
  add column audience_hours jsonb check (
    audience_hours is null
    or (jsonb_typeof(audience_hours) = 'array' and jsonb_array_length(audience_hours) = 24)
  ),
  add column audience_updated_at timestamptz;
grant select (audience_hours, audience_updated_at) on public.social_accounts to authenticated;
