import { randomBytes } from "node:crypto";
import { Pool } from "pg";

import { runMigrations } from "./migrate.ts";
import { loadMigrations } from "./migrations.ts";
import { dateAsText } from "./pool.ts";

/**
 * A private copy of the schema for one test file, so tests that write never touch real rows: a
 * schema named `qtest_<random>` is created, the migrations run inside it, and it is dropped at the
 * end. Opt-in: tests that need it run only when TEST_DATABASE_URL is set (`npm run test:db`).
 */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL?.trim() || undefined;

export interface TestSchema {
  pool: Pool;
  drop(): Promise<void>;
}

/** `migrate: false` gives an empty schema, for tests of the migrations themselves. */
export async function createTestSchema(url: string, { migrate = true }: { migrate?: boolean } = {}): Promise<TestSchema> {
  const name = `qtest_${randomBytes(6).toString("hex")}`;
  const control = new Pool({ connectionString: url, max: 1 });
  await control.query(`CREATE SCHEMA ${name}`);
  // Same driver settings as the application, so the code under test sees the values it sees in production.
  const pool = new Pool({ connectionString: url, max: 4, options: `-c search_path=${name}`, types: dateAsText });
  try {
    if (migrate) await runMigrations(pool, await loadMigrations());
  } catch (error) {
    await pool.end();
    await control.query(`DROP SCHEMA ${name} CASCADE`);
    await control.end();
    throw error;
  }
  return {
    pool,
    async drop() {
      await pool.end();
      await control.query(`DROP SCHEMA ${name} CASCADE`);
      await control.end();
    },
  };
}
