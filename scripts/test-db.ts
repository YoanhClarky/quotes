import { spawnSync } from "node:child_process";
import nextEnv from "@next/env";

import { migrationDatabaseUrl } from "../lib/db/pool.ts";
import { loadMigrationEnv } from "./load-migration-env.ts";

// Runs the tests that need PostgreSQL (lib/**/*.db.test.ts), each in a throw-away schema of its own
// (lib/db/testing.ts). Real rows are never read or written.
//
// Creating a schema and its tables is exactly what the application's role cannot do, so these tests use the owner:
// TEST_DATABASE_URL if set, else MIGRATION_DATABASE_URL (the shell or .env.migration), else DATABASE_URL (a single role).
nextEnv.loadEnvConfig(process.cwd());
loadMigrationEnv();

const url = process.env.TEST_DATABASE_URL?.trim() || migrationDatabaseUrl();
if (!url) {
  console.error("Set DATABASE_URL (or MIGRATION_DATABASE_URL) first: these tests need a PostgreSQL server.");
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
