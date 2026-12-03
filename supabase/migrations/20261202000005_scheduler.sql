-- ============================================================================
-- ReelFlow AI — scheduler (Supabase pg_cron + pg_net, both free)
--
-- Every minute pg_cron POSTs to <app_url>/api/cron/tick with the CRON_SECRET
-- bearer token. Both values are read from Supabase Vault at run time, so
-- nothing environment-specific is stored in this migration. Until the two
-- secrets exist the tick is a no-op (e.g. before the app is deployed).
--
-- Set them once (SQL editor), after deploying:
--   select vault.create_secret('https://your-app.vercel.app', 'reelflow_app_url');
--   select vault.create_secret('<same value as CRON_SECRET>', 'reelflow_cron_secret');
--
-- Local development: pg_cron cannot reach your laptop, so run `npm run jobs:dev`.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ── Tick: call the job runner ───────────────────────────────────────────────

create or replace function public.trigger_job_runner()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'reelflow_app_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'reelflow_cron_secret';

  if v_url is null or v_secret is null then
    return null; -- not configured yet
  end if;

  return net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret
    ),
    body := jsonb_build_object('source', 'pg_cron', 'at', now()),
    timeout_milliseconds := 55000
  );
end;
$$;

-- ── Daily maintenance (keeps the free 500 MB database small) ────────────────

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
  delete from cron.job_run_details where end_time < now() - interval '3 days';
end;
$$;

revoke execute on function public.trigger_job_runner() from public, anon, authenticated;
revoke execute on function public.run_maintenance() from public, anon, authenticated;

-- cron.schedule upserts by job name, so re-running this migration is safe.
select cron.schedule('reelflow-tick', '* * * * *', $$select public.trigger_job_runner()$$);
select cron.schedule('reelflow-maintenance', '17 3 * * *', $$select public.run_maintenance()$$);
