import { spawnSync } from "node:child_process";
import nextEnv from "@next/env";

// Runs the tests that need PostgreSQL (lib/**/*.db.test.ts) against DATABASE_URL, each in a
// throw-away schema of its own (lib/db/testing.ts). Real rows are never read or written.
nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("Set DATABASE_URL first: these tests need a PostgreSQL server.");
  process.exit(2);
}

// `npm run test:db -- lib/db/migrate.db.test.ts` runs one file; with no argument, all of them.
const files = process.argv.slice(2);
const result = spawnSync(
  process.execPath,
  ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "--test", ...(files.length > 0 ? files : ["lib/**/*.db.test.ts"])],
  { stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL: url } },
);
process.exit(result.status ?? 1);
