-- ============================================================================
-- ReelFlow AI — dashboard read model
-- One round trip for the Overview page. SECURITY INVOKER (default), so RLS
-- applies: non-admins get zeros.
-- ============================================================================

create or replace function public.get_overview_stats()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with settings as (
    select coalesce((select timezone from public.app_settings limit 1), 'UTC') as tz
  ),
  days as (
    select generate_series(
      (now() at time zone (select tz from settings))::date - 6,
      (now() at time zone (select tz from settings))::date,
      interval '1 day'
    )::date as day
  ),
  published as (
    select (p.published_at at time zone (select tz from settings))::date as day, p.platform
      from public.publications p
     where p.status = 'published'
       and p.published_at >= now() - interval '8 days'
  )
  select jsonb_build_object(
    'total_videos',          (select count(*) from public.reels),
    'awaiting_processing',   (select count(*) from public.reels where status in ('uploaded', 'processing')),
    'products_identified',   (select count(*) from public.reels where product_id is not null),
    'awaiting_approval',     (select count(*) from public.reels where status = 'awaiting_approval'),
    'scheduled',             (select count(*) from public.publications where status = 'scheduled'),
    'published_instagram',   (select count(*) from public.publications where status = 'published' and platform = 'instagram'),
    'published_facebook',    (select count(*) from public.publications where status = 'published' and platform = 'facebook'),
    'failed_posts',          (select count(*) from public.publications where status = 'failed'),
    'last_7_days', jsonb_build_object(
      'total_videos',        (select count(*) from public.reels where created_at >= now() - interval '7 days'),
      'published_instagram', (select count(*) from public.publications where status = 'published' and platform = 'instagram' and published_at >= now() - interval '7 days'),
      'published_facebook',  (select count(*) from public.publications where status = 'published' and platform = 'facebook' and published_at >= now() - interval '7 days'),
      'failed_posts',        (select count(*) from public.publications where status = 'failed' and updated_at >= now() - interval '7 days')
    ),
    'pipeline', coalesce(
      (select jsonb_object_agg(status, n)
         from (select status, count(*) as n from public.reels group by status) s),
      '{}'::jsonb
    ),
    'published_by_day', (
      select jsonb_agg(
               jsonb_build_object(
                 'day', d.day,
                 'instagram', (select count(*) from published p where p.day = d.day and p.platform = 'instagram'),
                 'facebook',  (select count(*) from published p where p.day = d.day and p.platform = 'facebook')
               ) order by d.day)
        from days d
    ),
    'timezone', (select tz from settings)
  );
$$;

revoke execute on function public.get_overview_stats() from public, anon;
grant execute on function public.get_overview_stats() to authenticated, service_role;
