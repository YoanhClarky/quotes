import { Pool, types, type CustomTypesConfig } from "pg";

declare global {
  var quotesPostgresPool: Pool | undefined;
}

const DATE_OID = 1082;

/**
 * A `date` column comes back as the text "2024-12-03", not as a JavaScript Date. The driver would
 * build a Date at local midnight, and turning that into "YYYY-MM-DD" with toISOString() (which
 * reads UTC) gives the day before on any server east of Greenwich: every quote would show up one
 * day early. A calendar date has no time zone, so it stays a string.
 */
export const dateAsText: CustomTypesConfig = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === DATE_OID ? (value: string) => value : types.getTypeParser(oid, format as "text")) as CustomTypesConfig["getTypeParser"],
};

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * The owner's URL, for the commands that change the database (`npm run db:migrate`, `npm run db:roles`): the site itself never
 * uses it. `MIGRATION_DATABASE_URL`, and when it is not set `DATABASE_URL`, so a setup with a single role keeps working.
 */
export function migrationDatabaseUrl(): string | undefined {
  return process.env.MIGRATION_DATABASE_URL?.trim() || process.env.DATABASE_URL?.trim() || undefined;
}

/** A pool for the owner role. Not shared and not cached: a command opens it, uses it and ends it. No statement timeout, a migration can be long. */
export function getMigrationPool(): Pool {
  const connectionString = migrationDatabaseUrl();
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL (or DATABASE_URL) is required to change the database.");
  return new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 5_000,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
    types: dateAsText,
  });
}

export function getPool(): Pool {
  if (!databaseConfigured()) throw new Error("DATABASE_URL is required for PostgreSQL operations.");
  if (!globalThis.quotesPostgresPool) {
    globalThis.quotesPostgresPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      // A statement that runs longer than this is stopped by the database, and a connection left in the middle of a
      // transaction is closed after a minute: a slow query (or a hostile one) cannot hold the pool for ever.
      statement_timeout: 30_000,
      idle_in_transaction_session_timeout: 60_000,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
      types: dateAsText,
    });
  }
  return globalThis.quotesPostgresPool;
}
