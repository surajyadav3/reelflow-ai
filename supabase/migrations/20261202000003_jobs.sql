-- ============================================================================
-- ReelFlow AI — persistent job queue
-- Postgres-backed queue (no Redis, no worker server). The /api/cron/tick route
-- claims jobs with FOR UPDATE SKIP LOCKED, runs them, and completes or fails
-- them. Failed jobs retry with exponential backoff up to max_attempts.
-- Service role only.
-- ============================================================================

create type public.job_status as enum ('queued', 'running', 'completed', 'failed');

create table public.jobs (
  id bigint generated always as identity primary key,
  -- Dotted handler name, e.g. system.ping, drive.sync, publish.instagram
  type text not null check (type ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  status public.job_status not null default 'queued',
  priority smallint not null default 0,
  run_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 5 check (max_attempts between 1 and 25),
  -- While a job with this key is queued or running, identical enqueues are ignored.
  dedupe_key text check (char_length(dedupe_key) <= 200),
  locked_at timestamptz,
  last_error text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index jobs_ready_idx on public.jobs (priority desc, run_at) where status = 'queued';
create index jobs_running_idx on public.jobs (locked_at) where status = 'running';
create index jobs_completed_at_idx on public.jobs (completed_at) where status = 'completed';
create unique index jobs_dedupe_idx
  on public.jobs (dedupe_key)
  where dedupe_key is not null and status in ('queued', 'running');

create trigger set_updated_at before update on public.jobs
  for each row execute function public.set_updated_at();

alter table public.jobs enable row level security;
revoke all on public.jobs from anon, authenticated;
grant all on public.jobs to service_role;

-- ── enqueue_job ─────────────────────────────────────────────────────────────
-- Returns the new job id, or NULL when a job with the same dedupe_key is
-- already queued/running.

create or replace function public.enqueue_job(
  p_type text,
  p_payload jsonb default '{}'::jsonb,
  p_run_at timestamptz default now(),
  p_dedupe_key text default null,
  p_max_attempts integer default 5,
  p_priority smallint default 0
)
returns bigint
language sql
set search_path = ''
as $$
  insert into public.jobs (type, payload, run_at, dedupe_key, max_attempts, priority)
  values (p_type, coalesce(p_payload, '{}'::jsonb), coalesce(p_run_at, now()),
          p_dedupe_key, p_max_attempts, p_priority)
  on conflict (dedupe_key) where dedupe_key is not null and status in ('queued', 'running')
  do nothing
  returning id;
$$;

-- ── claim_jobs ──────────────────────────────────────────────────────────────
-- Atomically claims up to p_limit due jobs. Jobs stuck in `running` longer than
-- p_lock_timeout (crashed tick) are reclaimed, or failed if out of attempts.

create or replace function public.claim_jobs(
  p_limit integer default 5,
  p_lock_timeout interval default interval '5 minutes'
)
returns setof public.jobs
language plpgsql
set search_path = ''
as $$
begin
  update public.jobs
     set status = 'failed',
         locked_at = null,
         last_error = concat_ws(' | ', last_error, 'Timed out while running')
   where status = 'running'
     and locked_at < now() - p_lock_timeout
     and attempts >= max_attempts;

  return query
  with candidates as (
    select j.id
      from public.jobs j
     where (j.status = 'queued' and j.run_at <= now())
        or (j.status = 'running' and j.locked_at < now() - p_lock_timeout)
     order by j.priority desc, j.run_at
     limit greatest(p_limit, 0)
     for update skip locked
  )
  update public.jobs j
     set status = 'running',
         locked_at = now(),
         attempts = j.attempts + 1
    from candidates c
   where j.id = c.id
  returning j.*;
end;
$$;

-- ── complete_job ────────────────────────────────────────────────────────────

create or replace function public.complete_job(p_id bigint)
returns boolean
language sql
set search_path = ''
as $$
  with done as (
    update public.jobs
       set status = 'completed',
           completed_at = now(),
           locked_at = null,
           last_error = null
     where id = p_id and status = 'running'
    returning 1
  )
  select exists (select 1 from done);
$$;

-- ── fail_job ────────────────────────────────────────────────────────────────
-- Re-queues with exponential backoff (30s, 60s, 120s … capped at 1h) while
-- attempts remain and p_retry is true; otherwise marks the job failed.
-- Returns the resulting status, or NULL if the job wasn't running.

create or replace function public.fail_job(
  p_id bigint,
  p_error text,
  p_retry boolean default true
)
returns public.job_status
language sql
set search_path = ''
as $$
  update public.jobs
     set status = case
           when p_retry and attempts < max_attempts then 'queued'::public.job_status
           else 'failed'::public.job_status
         end,
         run_at = case
           when p_retry and attempts < max_attempts
             then now() + least(interval '1 hour',
                                interval '30 seconds' * power(2, greatest(attempts - 1, 0)))
           else run_at
         end,
         locked_at = null,
         last_error = left(coalesce(p_error, 'Unknown error'), 2000)
   where id = p_id and status = 'running'
  returning status;
$$;

revoke execute on function public.enqueue_job(text, jsonb, timestamptz, text, integer, smallint)
  from public, anon, authenticated;
revoke execute on function public.claim_jobs(integer, interval) from public, anon, authenticated;
revoke execute on function public.complete_job(bigint) from public, anon, authenticated;
revoke execute on function public.fail_job(bigint, text, boolean) from public, anon, authenticated;

grant execute on function public.enqueue_job(text, jsonb, timestamptz, text, integer, smallint)
  to service_role;
grant execute on function public.claim_jobs(integer, interval) to service_role;
grant execute on function public.complete_job(bigint) to service_role;
grant execute on function public.fail_job(bigint, text, boolean) to service_role;
