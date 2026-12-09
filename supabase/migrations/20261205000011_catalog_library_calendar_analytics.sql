-- ReelFlow AI — product catalogue, content library, posting calendar, analytics.
-- Ideas adapted from a content-production DAM, rebuilt for a solo, free-tier app:
--   * Product catalogue: public Shopify / WooCommerce catalogues → products
--     (no store tokens), refreshed daily by the job runner.
--   * Content library: tags + notes on each file, and collections.
--   * Posting calendar: no new tables (publications.scheduled_at).
--   * Analytics: Meta insights for posts ReelFlow published, refreshed twice a day.

-- ── Product catalogue ───────────────────────────────────────────────────────
alter table public.product_websites
  add column product_count integer not null default 0 check (product_count >= 0);

alter table public.products
  -- In stock on the site (null = the site doesn't say).
  add column available boolean,
  -- Set when a complete sync no longer finds the product; cleared if it returns.
  -- Rows are kept so Reels linked to them don't lose their link.
  add column removed_at timestamptz;

create index products_website_live_idx on public.products (website_id) where removed_at is null;

-- Products whose name best matches a file name (pg_trgm). SECURITY INVOKER:
-- RLS applies, so only admins get rows.
create or replace function public.match_products(p_query text, p_limit integer default 5)
returns table (id uuid, product_name text, product_url text, image_url text, price numeric, currency char(3), website_name text, score real)
language sql
stable
set search_path = ''
as $$
  select p.id, p.product_name, p.product_url, p.image_url, p.price, p.currency, w.name,
         greatest(
           extensions.similarity(lower(p.product_name), lower(p_query)),
           -- the product name appears in the file name, or the search in the name
           extensions.word_similarity(lower(p.product_name), lower(p_query)),
           extensions.word_similarity(lower(p_query), lower(p.product_name))
         ) as score
    from public.products p
    join public.product_websites w on w.id = p.website_id
   where p.removed_at is null
     and w.is_active
     and char_length(trim(coalesce(p_query, ''))) >= 2
     and (lower(p.product_name) operator(extensions.%) lower(p_query)
          or lower(p.product_name) operator(extensions.<%) lower(p_query)
          or lower(p_query) operator(extensions.<%) lower(p.product_name))
   order by score desc, p.product_name
   limit least(greatest(coalesce(p_limit, 5), 1), 25);
$$;

revoke execute on function public.match_products(text, integer) from public, anon;
grant execute on function public.match_products(text, integer) to authenticated, service_role;

-- ── Content library ─────────────────────────────────────────────────────────
alter table public.reels
  add column tags text[] not null default '{}'
    check (cardinality(tags) <= 20),
  add column notes text check (char_length(notes) <= 2000);

create index reels_tags_idx on public.reels using gin (tags);

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 60),
  color text not null default 'slate'
    check (color in ('slate', 'indigo', 'emerald', 'amber', 'rose', 'sky', 'violet')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index collections_name_idx on public.collections (lower(trim(name)));

create table public.collection_reels (
  collection_id uuid not null references public.collections (id) on delete cascade,
  reel_id uuid not null references public.reels (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, reel_id)
);
create index collection_reels_reel_idx on public.collection_reels (reel_id);

create trigger set_updated_at before update on public.collections
  for each row execute function public.set_updated_at();

alter table public.collections enable row level security;
alter table public.collection_reels enable row level security;
revoke all on public.collections, public.collection_reels from anon;
grant select, insert, update, delete on public.collections, public.collection_reels to authenticated;
grant all on public.collections, public.collection_reels to service_role;

create policy "collections: admin all"
  on public.collections for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "collection_reels: admin all"
  on public.collection_reels for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- ── Analytics ───────────────────────────────────────────────────────────────
alter table public.publications
  add column insights_refreshed_at timestamptz;

create index publications_insights_due_idx
  on public.publications (insights_refreshed_at nulls first)
  where status = 'published';

-- Latest snapshot per publication. security_invoker: RLS of the caller applies.
create view public.publication_metrics with (security_invoker = true) as
  select distinct on (s.publication_id)
         s.publication_id, s.views, s.reach, s.likes, s.comments, s.shares, s.saves, s.recorded_at
    from public.analytics_snapshots s
   order by s.publication_id, s.recorded_at desc;

revoke all on public.publication_metrics from anon;
grant select on public.publication_metrics to authenticated, service_role;

-- ── Maintenance: also trim old metric snapshots (keeps the free DB small) ──
create or replace function public.run_maintenance()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.jobs
   where status = 'completed' and completed_at < now() - interval '14 days';
  delete from public.jobs
   where status = 'failed' and updated_at < now() - interval '60 days';
  delete from public.oauth_states where expires_at < now();
  delete from public.activity_log where created_at < now() - interval '180 days';
  -- Keep the newest snapshot of every post forever; history for 120 days.
  delete from public.analytics_snapshots s
   where s.recorded_at < now() - interval '120 days'
     and exists (
       select 1 from public.analytics_snapshots n
        where n.publication_id = s.publication_id and n.recorded_at > s.recorded_at
     );
  delete from cron.job_run_details where end_time < now() - interval '3 days';
end;
$$;

revoke execute on function public.run_maintenance() from public, anon, authenticated;
