-- ============================================================================
-- ReelFlow AI — security
-- * public.users mirrors auth.users (trigger)
-- * is_admin() gate used by every RLS policy
-- * RLS on every table; tokens hidden from the `authenticated` role
-- * Service-role-only tables: jobs (next migration), oauth_states
-- ============================================================================

-- ── Mirror auth.users → public.users ────────────────────────────────────────

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email)
  values (new.id, lower(new.email))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert or update of email on auth.users
  for each row
  when (new.email is not null)
  execute function public.handle_new_auth_user();

-- ── Admin gate ──────────────────────────────────────────────────────────────
-- SECURITY DEFINER so policies on public.users don't recurse into themselves.

create or replace function public.is_admin()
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

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated, service_role;

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ── Enable RLS everywhere ───────────────────────────────────────────────────

alter table public.users enable row level security;
alter table public.app_settings enable row level security;
alter table public.product_websites enable row level security;
alter table public.products enable row level security;
alter table public.reels enable row level security;
alter table public.product_candidates enable row level security;
alter table public.generated_content enable row level security;
alter table public.social_accounts enable row level security;
alter table public.integration_connections enable row level security;
alter table public.publications enable row level security;
alter table public.analytics_snapshots enable row level security;
alter table public.activity_log enable row level security;
alter table public.oauth_states enable row level security;

-- Explicit baseline grants (don't rely on project default privileges), then
-- narrowed per table below. RLS still filters every row.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- The anonymous role never reads or writes app data.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- ── users ───────────────────────────────────────────────────────────────────
-- Readable by the user themself and by admins. Writes only via service role
-- (trigger + sign-in sync), so nobody can grant themselves is_admin.

revoke insert, update, delete on public.users from authenticated;

create policy "users: read own row or admin"
  on public.users for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

-- ── app_settings ────────────────────────────────────────────────────────────

revoke insert, delete on public.app_settings from authenticated;
-- last_tick_at is written by the job runner (service role) only.
revoke update on public.app_settings from authenticated;
grant update (require_approval, match_confidence_threshold, default_platforms, timezone)
  on public.app_settings to authenticated;

create policy "app_settings: admin read"
  on public.app_settings for select to authenticated
  using ((select public.is_admin()));

create policy "app_settings: admin update"
  on public.app_settings for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ── Admin full-access tables ────────────────────────────────────────────────

create policy "product_websites: admin all"
  on public.product_websites for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "products: admin all"
  on public.products for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "reels: admin all"
  on public.reels for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "product_candidates: admin all"
  on public.product_candidates for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "generated_content: admin all"
  on public.generated_content for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "publications: admin all"
  on public.publications for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Metrics come from Meta via the job runner; admins only read them.
revoke insert, update, delete on public.analytics_snapshots from authenticated;
create policy "analytics_snapshots: admin read"
  on public.analytics_snapshots for select to authenticated
  using ((select public.is_admin()));

-- Activity is append-only for admins.
revoke update, delete on public.activity_log from authenticated;
create policy "activity_log: admin read"
  on public.activity_log for select to authenticated
  using ((select public.is_admin()));
create policy "activity_log: admin insert"
  on public.activity_log for insert to authenticated
  with check ((select public.is_admin()));

-- ── Token-bearing tables ────────────────────────────────────────────────────
-- Admins may read everything EXCEPT the encrypted token columns. All writes go
-- through server code using the service role after an admin check.

revoke all on public.social_accounts from authenticated;
grant select (
  id, platform, account_id, account_name, username, profile_picture_url,
  linked_page_id, token_expires_at, scopes, connection_status, last_error,
  connected_by, created_at, updated_at
) on public.social_accounts to authenticated;

create policy "social_accounts: admin read"
  on public.social_accounts for select to authenticated
  using ((select public.is_admin()));

revoke all on public.integration_connections from authenticated;
grant select (
  id, provider, account_email, scopes, settings, connection_status,
  last_synced_at, last_error, connected_by, created_at, updated_at
) on public.integration_connections to authenticated;

create policy "integration_connections: admin read"
  on public.integration_connections for select to authenticated
  using ((select public.is_admin()));

-- ── Service-role-only tables ────────────────────────────────────────────────
-- RLS enabled with no policies + privileges revoked = invisible to clients.

revoke all on public.oauth_states from authenticated;
