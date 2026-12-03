-- ReelFlow AI — Phase 4: publishing queue helpers.

-- ── defer_job ───────────────────────────────────────────────────────────────
-- Put a running job back in the queue without counting the attempt: used while
-- waiting on Meta (video processing, publish quota) or while posting is paused.
-- Returns false if the job wasn't running.
create or replace function public.defer_job(p_id bigint, p_delay_seconds integer, p_note text default null)
returns boolean
language sql
set search_path = ''
as $$
  with deferred as (
    update public.jobs
       set status = 'queued',
           run_at = now() + make_interval(secs => greatest(p_delay_seconds, 1)),
           attempts = greatest(attempts - 1, 0),
           locked_at = null,
           last_error = left(p_note, 2000)
     where id = p_id and status = 'running'
    returning 1
  )
  select exists (select 1 from deferred);
$$;

revoke execute on function public.defer_job(bigint, integer, text) from public, anon, authenticated;
grant execute on function public.defer_job(bigint, integer, text) to service_role;

-- ── Spacing between posts ───────────────────────────────────────────────────
-- Dropping many files into the folder at once shouldn't flood followers (or hit
-- Instagram's 24-hour publishing limit): posts go out at least this far apart.
alter table public.app_settings
  add column post_spacing_minutes integer not null default 30
    check (post_spacing_minutes between 0 and 1440);
grant update (post_spacing_minutes) on public.app_settings to authenticated;

-- Publications due/scheduled lookups by time.
create index publications_scheduled_at_idx on public.publications (scheduled_at desc)
  where status in ('scheduled', 'publishing', 'published');
