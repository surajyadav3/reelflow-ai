import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/**
 * `npm run test:live` — runs *.live.test.ts against the Supabase project in
 * .env.local (real Postgres + RLS + PostgREST). Tests create rows with a
 * `livetest-` prefix and delete them afterwards. Never run against production
 * data you care about while a real Drive connection exists (the test skips then).
 */
export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.live.test.ts"],
    env: loadEnv(mode, process.cwd(), ""),
    testTimeout: 60_000,
    fileParallelism: false,
  },
}));
