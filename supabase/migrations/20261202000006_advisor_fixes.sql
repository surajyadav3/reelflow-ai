-- ReelFlow AI — fixes from the Supabase security/performance advisors.
-- 1. Move the RLS admin gate out of the API-exposed `public` schema, so it
--    can't be called as /rest/v1/rpc/is_admin. Policies still use it.
-- 2. Index the composite foreign key publications(social_account_id, platform).

-- ── 1. private.is_admin() ───────────────────────────────────────────────────
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select u.is_admin from public.users u where u.id = (select auth.uid())),
    false
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated, service_role;

-- Repoint every policy that references public.is_admin(). With an empty
-- search_path, pg_policies deparses names fully qualified.
do $$
declare
  p record;
  stmt text;
begin
  perform set_config('search_path', '', true);
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and (qual like '%public.is_admin()%' or with_check like '%public.is_admin()%')
  loop
    stmt := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if p.qual is not null then
      stmt := stmt || ' using (' || replace(p.qual, 'public.is_admin()', 'private.is_admin()') || ')';
    end if;
    if p.with_check is not null then
      stmt := stmt || ' with check (' || replace(p.with_check, 'public.is_admin()', 'private.is_admin()') || ')';
    end if;
    execute stmt;
  end loop;
end;
$$;

drop function public.is_admin();

-- ── 2. Composite FK index (also serves single-column lookups) ───────────────
drop index if exists public.publications_social_account_id_idx;
create index publications_social_account_platform_idx
  on public.publications (social_account_id, platform);
