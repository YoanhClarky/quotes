import type { Pool, PoolClient } from "pg";

/**
 * Runs the schema migrations and remembers which ones ran, in the table `schema_migrations`.
 *
 * A migration is applied once. The first four were written before this table existed and are not
 * safe to replay on a database that holds data: 003 narrows the category check of `authors` to
 * eleven values, which fails as soon as an author has one of the twelve that 004 added. So a
 * database that already has their effects is recognised from its real schema (see `detectApplied`)
 * and those files are recorded as done, never run again.
 */

export interface Migration {
  name: string;
  sql: string;
}

export interface MigrationReport {
  /** Run just now. */
  applied: string[];
  /** Found already in place in a database that had no record yet, and recorded as such. */
  baselined: string[];
  /** Recorded as run by an earlier call. */
  alreadyApplied: string[];
}

export class MigrationError extends Error {
  readonly migration: string;
  constructor(migration: string, cause: unknown) {
    super(`La migration ${migration} a échoué (rien n'a été écrit pour elle) : ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
    this.migration = migration;
  }
}

/** Two deploys, or a deploy and a person, must not migrate at the same time: the second waits for the first. */
const LOCK_KEY = 7_261_001;

async function exists(client: PoolClient, sql: string): Promise<boolean> {
  return ((await client.query(sql)).rowCount ?? 0) > 0;
}

/**
 * Which of the first four migrations have visibly been applied to a database that has no record,
 * judged by what each one leaves behind. Checked one by one, so a database stopped half way is
 * only credited with what it really has and gets the rest.
 */
async function detectApplied(client: PoolClient): Promise<string[]> {
  const done: string[] = [];
  const tables = "SELECT 1 WHERE to_regclass('themes') IS NOT NULL AND to_regclass('authors') IS NOT NULL AND to_regclass('quotes') IS NOT NULL";
  if (!(await exists(client, tables))) return done;
  done.push("001_catalogue.sql");

  if (await exists(client, "SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'themes' AND column_name = 'category'")) {
    done.push("002_theme_categories.sql");
  }

  const check = (word: string) =>
    `SELECT 1 FROM pg_constraint WHERE conname = 'authors_category_check' AND conrelid = to_regclass('authors') AND pg_get_constraintdef(oid) LIKE '%${word}%'`;
  if (await exists(client, check("manga"))) done.push("003_author_manga_category.sql");
  if (await exists(client, check("mythology"))) done.push("004_author_categories.sql");
  return done;
}

export async function runMigrations(pool: Pool, migrations: Migration[]): Promise<MigrationReport> {
  const client = await pool.connect();
  const report: MigrationReport = { applied: [], baselined: [], alreadyApplied: [] };
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const recorded = new Set((await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((row) => row.name));

    // The first time this table is seen, a database that already has the catalogue came from the
    // time before it: record what it has instead of running it again.
    if (recorded.size === 0) {
      const known = new Set(migrations.map((migration) => migration.name));
      for (const name of await detectApplied(client)) {
        if (!known.has(name)) continue;
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING", [name]);
        recorded.add(name);
        report.baselined.push(name);
      }
    }

    for (const migration of migrations) {
      if (recorded.has(migration.name)) {
        if (!report.baselined.includes(migration.name)) report.alreadyApplied.push(migration.name);
        continue;
      }
      // The file and its record go in together or not at all.
      await client.query("BEGIN");
      try {
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [migration.name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new MigrationError(migration.name, error);
      }
      report.applied.push(migration.name);
    }
    return report;
  } finally {
    // The lock belongs to this connection, which goes back to the pool: release it explicitly.
    try {
      await client.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]);
    } finally {
      client.release();
    }
  }
}
