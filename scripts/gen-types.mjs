// npm run db:types — regenerate src/types/database.ts from the linked project.
// Connects with the database password (SUPABASE_DB_PASSWORD in .env.local), so it
// works with any CLI login, including access tokens without Management API config rights.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const password = process.env.SUPABASE_DB_PASSWORD;
if (!password) {
  console.error("Set SUPABASE_DB_PASSWORD in .env.local (your database password).");
  process.exit(1);
}

let poolerUrl;
try {
  poolerUrl = readFileSync("supabase/.temp/pooler-url", "utf8").trim();
} catch {
  console.error("Project not linked. Run: npm run db:link -- --project-ref <ref>");
  process.exit(1);
}

const url = new URL(poolerUrl);
url.password = password;

const types = execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["supabase", "gen", "types", "typescript", `--remote=${url}`, "--schema", "public"],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: process.platform === "win32" },
);
if (!types.includes("export type Database")) {
  console.error("Type generation returned no types.");
  process.exit(1);
}
writeFileSync("src/types/database.ts", types);
console.log("✓ src/types/database.ts updated");
