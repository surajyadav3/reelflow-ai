// Local stand-in for Supabase pg_cron: calls the job runner every minute.
// pg_cron in the cloud cannot reach localhost, so run this next to `npm run dev`:
//   npm run jobs:dev
const url = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/api/cron/tick`;
const secret = process.env.CRON_SECRET;
const intervalMs = Number(process.env.JOBS_DEV_INTERVAL_MS ?? 60_000);

if (!secret) {
  console.error("CRON_SECRET is not set in .env.local — see .env.example.");
  process.exit(1);
}

async function tick() {
  const started = new Date();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({ source: "jobs:dev" }),
    });
    const body = await res.text();
    console.log(`[${started.toLocaleTimeString()}] ${res.status} ${body}`);
  } catch (err) {
    console.log(`[${started.toLocaleTimeString()}] tick failed: ${err.message} (is \`npm run dev\` running?)`);
  }
}

console.log(`Calling ${url} every ${intervalMs / 1000}s. Ctrl+C to stop.`);
await tick();
setInterval(tick, intervalMs);
