// Run: npm run test:db  — no Docker or Supabase account needed.
// Applies supabase/migrations to PGlite (real Postgres in WASM) with minimal
// stand-ins for Supabase-only pieces, then asserts security + queue behaviour.
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MIG = process.argv[2] ?? fileURLToPath(new URL("../migrations", import.meta.url));
const db = new PGlite({ extensions: { pg_trgm } });

const STUBS = `
create schema extensions;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema auth to authenticated, service_role, anon;
grant execute on function auth.uid() to authenticated, service_role, anon;
-- Supabase grants the API roles usage on the extensions schema (pg_trgm lives there).
grant usage on schema extensions to authenticated, service_role, anon;
create schema cron; create table cron.job_run_details (end_time timestamptz);
create function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
create schema net;
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
  returns bigint language sql as $$ select 42::bigint $$;
create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
`;
await db.exec(STUBS);

for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort()) {
  let sql = readFileSync(join(MIG, f), "utf8")
    .replace(/create extension if not exists pg_cron;/g, "-- (stubbed) pg_cron")
    .replace(/create extension if not exists pg_net with schema extensions;/g, "-- (stubbed) pg_net");
  try { await db.exec(sql); console.log("✓ applied", f); }
  catch (e) { console.error("✗ FAILED", f, "\n ", e.message); process.exit(1); }
}

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => { if (cond) pass++; else fail++; console.log(`${cond ? "  PASS" : "  FAIL"} ${name} ${extra}`); };
async function expectError(name, fn, re) {
  try { await fn(); ok(name, false, "(no error)"); }
  catch (e) { ok(name, re.test(e.message), `→ ${e.message.slice(0, 90)}`); }
}
const as = async (role, sub, fn) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const q = (s, p) => db.query(s, p);

// ── users mirror + admin gate
const { rows: [admin] } = await q("insert into auth.users (email) values ('Admin@Example.com') returning id");
const { rows: [other] } = await q("insert into auth.users (email) values ('other@example.com') returning id");
const mirrored = await q("select email from public.users order by email");
ok("auth.users trigger mirrors users (lower-cased)", mirrored.rows.map(r => r.email).join() === "admin@example.com,other@example.com");
await q("update public.users set is_admin = true where id = $1", [admin.id]);

// seed data as superuser
const { rows: [site] } = await q("insert into product_websites (name, base_url) values ('Store One', 'https://store-one.example') returning id");
const { rows: [prod] } = await q("insert into products (website_id, product_name, product_url) values ($1, 'Wireless Earbuds Pro', 'https://store-one.example/p/earbuds') returning id", [site.id]);
const { rows: [reel] } = await q("insert into reels (drive_file_id, file_name, mime_type, status, product_id) values ('drv1','earbuds.mp4','video/mp4','awaiting_approval',$1) returning id", [prod.id]);
const { rows: [ig] } = await q("insert into social_accounts (platform, account_id, account_name, encrypted_access_token) values ('instagram','1789','My IG','v1:secret') returning id");
const { rows: [fb] } = await q("insert into social_accounts (platform, account_id, account_name, encrypted_access_token) values ('facebook','5551','My Page','v1:secret') returning id");

// ── admin gate lives outside the API schema
ok("is_admin() not in public schema", (await q("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'is_admin'")).rows[0].n === 0);
ok("all admin policies use private.is_admin()", (await q("select count(*)::int as n from pg_policies where schemaname = 'public' and (qual like '%private.is_admin()%' or with_check like '%private.is_admin()%')")).rows[0].n >= 10);

// ── non-admin sees nothing
await as("authenticated", other.id, async () => {
  ok("non-admin: reels hidden by RLS", (await q("select * from reels")).rows.length === 0);
  ok("non-admin: sees only own users row", (await q("select * from users")).rows.length === 1);
  ok("non-admin: is_admin() false", (await q("select private.is_admin() as a")).rows[0].a === false);
  const s = (await q("select get_overview_stats() as s")).rows[0].s;
  ok("non-admin: overview stats are zero", s.total_videos === 0);
});
await expectError("non-admin: cannot insert reels", () =>
  as("authenticated", other.id, () => q("insert into reels (drive_file_id, file_name, mime_type) values ('x','x.mp4','video/mp4')")), /row-level security/);

// ── admin
await as("authenticated", admin.id, async () => {
  ok("admin: reads reels", (await q("select * from reels")).rows.length === 1);
  ok("admin: reads social account (safe columns)", (await q("select id, account_name from social_accounts")).rows.length === 2);
  await q("update app_settings set match_confidence_threshold = 0.8, timezone = 'Asia/Kolkata'");
  ok("admin: can update settings", (await q("select match_confidence_threshold from app_settings")).rows[0].match_confidence_threshold === "0.80");
  await q("insert into activity_log (event, message) values ('settings.updated', 'Changed threshold')");
  ok("admin: can append activity", true);
  const s = (await q("select get_overview_stats() as s")).rows[0].s;
  ok("admin: overview stats", s.total_videos === 1 && s.awaiting_approval === 1 && s.products_identified === 1 && s.published_by_day.length === 7 && s.timezone === "Asia/Kolkata", JSON.stringify(s.pipeline));
});
await expectError("admin: encrypted token column NOT readable", () =>
  as("authenticated", admin.id, () => q("select encrypted_access_token from social_accounts")), /permission denied/);
await expectError("admin: cannot write tokens", () =>
  as("authenticated", admin.id, () => q("update social_accounts set encrypted_access_token = 'x'")), /permission denied/);
await expectError("admin: cannot self-grant is_admin", () =>
  as("authenticated", admin.id, () => q("update users set is_admin = true")), /permission denied/);
await expectError("admin: cannot write last_tick_at", () =>
  as("authenticated", admin.id, () => q("update app_settings set last_tick_at = now()")), /permission denied/);
await expectError("admin: jobs table invisible", () =>
  as("authenticated", admin.id, () => q("select * from jobs")), /permission denied/);
await expectError("admin: cannot call claim_jobs", () =>
  as("authenticated", admin.id, () => q("select * from claim_jobs()")), /permission denied/);
await expectError("anon: no access to reels", () =>
  as("anon", null, () => q("select * from reels")), /permission denied/);
await expectError("activity_log is append-only", () =>
  as("authenticated", admin.id, () => q("delete from activity_log")), /permission denied/);

// ── publications constraints
await expectError("platform must match account platform", () =>
  q("insert into publications (reel_id, social_account_id, platform) values ($1, $2, 'facebook')", [reel.id, ig.id]), /foreign key/);
await q("insert into publications (reel_id, social_account_id, platform) values ($1, $2, 'instagram')", [reel.id, ig.id]);
await expectError("duplicate publish to same account blocked", () =>
  q("insert into publications (reel_id, social_account_id, platform) values ($1, $2, 'instagram')", [reel.id, ig.id]), /duplicate key/);
await q("update publications set status = 'cancelled' where social_account_id = $1", [ig.id]);
await q("insert into publications (reel_id, social_account_id, platform) values ($1, $2, 'instagram')", [reel.id, ig.id]);
ok("re-publish allowed after cancel", true);
await expectError("scheduled requires scheduled_at", () =>
  q("insert into publications (reel_id, social_account_id, platform, status) values ($1, $2, 'facebook', 'scheduled')", [reel.id, fb.id]), /publications_scheduled_has_time/);
await expectError("published requires media_id", () =>
  q("insert into publications (reel_id, social_account_id, platform, status) values ($1, $2, 'facebook', 'published')", [reel.id, fb.id]), /publications_published_has_media/);
await q("insert into publications (reel_id, social_account_id, platform, status, media_id, published_at) values ($1, $2, 'facebook', 'published', 'm1', now())", [reel.id, fb.id]);
const s2 = (await q("select get_overview_stats() as s")).rows[0].s;
ok("published shows in stats + today's bucket", s2.published_facebook === 1 && s2.published_by_day.at(-1).facebook === 1, JSON.stringify(s2.published_by_day.at(-1)));
await expectError("duplicate drive_file_id blocked", () =>
  q("insert into reels (drive_file_id, file_name, mime_type) values ('drv1','dup.mp4','video/mp4')"), /duplicate key/);
await expectError("non-video mime rejected", () =>
  q("insert into reels (drive_file_id, file_name, mime_type) values ('drv2','a.pdf','application/pdf')"), /check constraint/);
await expectError("more than 30 hashtags rejected", () =>
  q("insert into generated_content (reel_id, version, hashtags) values ($1, 1, $2)", [reel.id, Array.from({ length: 31 }, (_, i) => `#t${i}`)]), /check constraint/);

// ── photos + posting settings (Phase 4)
await q("insert into reels (drive_file_id, file_name, mime_type, media_kind) values ('img1','a.jpg','image/jpeg','image')");
ok("image reels allowed", true);
await expectError("image kind with a video mime rejected", () =>
  q("insert into reels (drive_file_id, file_name, mime_type, media_kind) values ('img2','a.mp4','video/mp4','image')"), /reels_mime_matches_kind/);
ok("automatic posting is the default", (await q("select require_approval from app_settings")).rows[0].require_approval === false);
await as("authenticated", admin.id, async () => {
  await q("update app_settings set caption_template = 'New: {title}', default_hashtags = '{#reels}', publishing_paused = true");
  ok("admin: can edit caption template, hashtags, pause", (await q("select publishing_paused from app_settings")).rows[0].publishing_paused === true);
});
await expectError("admin: cannot toggle account publishing directly", () =>
  as("authenticated", admin.id, () => q("update social_accounts set publishing_enabled = true")), /permission denied/);

// ── job queue (as service_role)
await as("service_role", null, async () => {
  const a = (await q("select enqueue_job('system.ping', '{\"n\":1}', now(), 'ping-1') as id")).rows[0].id;
  const b = (await q("select enqueue_job('system.ping', '{\"n\":2}', now(), 'ping-1') as id")).rows[0].id;
  ok("enqueue dedupes by key", a !== null && b === null);
  let claimed = (await q("select * from claim_jobs(10)")).rows;
  ok("claim marks running + attempts=1", claimed.length === 1 && claimed[0].status === "running" && claimed[0].attempts === 1);
  ok("claim again returns nothing (locked)", (await q("select * from claim_jobs(10)")).rows.length === 0);
  const st = (await q("select fail_job($1, 'boom') as s", [a])).rows[0].s;
  const j = (await q("select status, run_at > now() + interval '20 seconds' as backoff from jobs where id=$1", [a])).rows[0];
  ok("fail_job requeues with backoff", st === "queued" && j.backoff === true);
  await q("update jobs set run_at = now() - interval '1 second' where id=$1", [a]);
  claimed = (await q("select * from claim_jobs(10)")).rows;
  ok("retry claimed with attempts=2", claimed[0]?.attempts === 2);
  ok("complete_job", (await q("select complete_job($1) as c", [a])).rows[0].c === true);
  const c = (await q("select enqueue_job('system.ping', '{}', now(), 'ping-1') as id")).rows[0].id;
  ok("dedupe key free again after completion", c !== null);
  await q("update jobs set max_attempts = 1 where id=$1", [c]);
  await q("select * from claim_jobs(10)");
  ok("fail_job w/o attempts left → failed", (await q("select fail_job($1,'x') as s", [c])).rows[0].s === "failed");
  const d = (await q("select enqueue_job('system.ping') as id")).rows[0].id;
  await q("select * from claim_jobs(10)");
  await q("update jobs set locked_at = now() - interval '10 minutes' where id=$1", [d]);
  ok("stale running job is reclaimed", (await q("select * from claim_jobs(10)")).rows[0]?.id === d);
  // d is running with attempts=2 now; defer it.
  ok("defer_job requeues", (await q("select defer_job($1, 60, 'waiting on Meta') as r", [d])).rows[0].r === true);
  const dj = (await q("select status, attempts, run_at > now() + interval '50 seconds' as later, last_error from jobs where id=$1", [d])).rows[0];
  ok("defer_job doesn't count the attempt", dj.status === "queued" && dj.attempts === 1 && dj.later && dj.last_error === "waiting on Meta");
  ok("defer_job on a non-running job → false", (await q("select defer_job($1, 60) as r", [d])).rows[0].r === false);
});
await expectError("authenticated cannot call defer_job", () =>
  as("authenticated", admin.id, () => q("select defer_job(1, 1)")), /permission denied/);
await expectError("service_role cannot call trigger_job_runner (pg_cron owner only)", () =>
  as("service_role", null, () => q("select public.trigger_job_runner()")), /permission denied/);
ok("trigger_job_runner no-op without vault secrets", (await q("select public.trigger_job_runner() as r")).rows[0].r === null);
await q("insert into vault.decrypted_secrets values ('reelflow_app_url','https://x.example'),('reelflow_cron_secret','s')");
ok("trigger_job_runner posts when configured", (await q("select public.trigger_job_runner() as r")).rows[0].r === 42);
await q("select public.run_maintenance()");
ok("run_maintenance runs", true);
await q("update reels set file_name = 'renamed.mp4'");
ok("updated_at trigger", (await q("select updated_at > created_at as u from reels")).rows[0].u === true);

// ── Product catalogue, library, analytics (migration 011)
await q("insert into products (website_id, product_name, product_url) values ($1, 'Red Leather Sneakers', 'https://store-one.example/p/red'), ($1, 'Blue Ceramic Mug', 'https://store-one.example/p/mug')", [site.id]);
await as("authenticated", admin.id, async () => {
  const m = (await q("select * from match_products('red sneakers', 3)")).rows;
  ok("match_products finds the product named in a file name", m[0]?.product_name === "Red Leather Sneakers", JSON.stringify(m.map(r => [r.product_name, r.score])));
  ok("match_products ignores tiny queries", (await q("select * from match_products('a')")).rows.length === 0);
  const { rows: [col] } = await q("insert into collections (name, color) values ('Summer', 'amber') returning id");
  await q("insert into collection_reels (collection_id, reel_id) values ($1, $2)", [col.id, reel.id]);
  ok("admin: collections + membership", (await q("select count(*)::int as n from collection_reels")).rows[0].n === 1);
  await q("update reels set tags = '{ugc,summer}', notes = 'first cut' where id = $1", [reel.id]);
  ok("admin: tag filter via array contains", (await q("select count(*)::int as n from reels where tags @> '{ugc}'")).rows[0].n === 1);
});
await expectError("collection names are unique (case-insensitive)", () => q("insert into collections (name) values ('  summer ')"), /collections_name_idx|duplicate/);
await expectError("collection colour is limited", () => q("insert into collections (name, color) values ('x', 'neon')"), /collections_color_check/);
await expectError("at most 20 tags", () => q("update reels set tags = (select array_agg('t' || g) from generate_series(1,21) g)"), /reels_tags_check/);
await as("authenticated", other.id, async () => {
  ok("non-admin: collections hidden", (await q("select * from collections")).rows.length === 0);
  ok("non-admin: match_products returns nothing", (await q("select * from match_products('red sneakers')")).rows.length === 0);
  ok("non-admin: publication_metrics hidden", (await q("select * from publication_metrics")).rows.length === 0);
});
await expectError("anon cannot read collections", () => as("anon", null, () => q("select * from collections")), /permission denied/);
await q("delete from collections");
ok("deleting a collection keeps the files", (await q("select count(*)::int as n from reels")).rows[0].n >= 1);
await q("update products set removed_at = now() where product_name = 'Blue Ceramic Mug'");
await as("authenticated", admin.id, async () => {
  ok("match_products skips removed products", (await q("select * from match_products('blue mug')")).rows.length === 0);
});
const { rows: [pubRow] } = await q("select id from publications where status = 'published' limit 1");
await q("insert into analytics_snapshots (publication_id, views, likes, recorded_at) values ($1, 10, 1, now() - interval '200 days'), ($1, 50, 4, now() - interval '130 days'), ($1, 90, null, now())", [pubRow.id]);
await as("authenticated", admin.id, async () => {
  const m = (await q("select * from publication_metrics")).rows;
  ok("publication_metrics = newest snapshot per post", m.length === 1 && Number(m[0].views) === 90 && m[0].likes === null);
});
await q("select public.run_maintenance()");
ok("maintenance trims old snapshots but keeps the newest", (await q("select count(*)::int as n from analytics_snapshots")).rows[0].n === 1);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
