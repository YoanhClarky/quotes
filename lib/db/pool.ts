import { Pool } from "pg";

declare global {
  var quotesPostgresPool: Pool | undefined;
}

export function databaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPool(): Pool {
  if (!databaseConfigured()) throw new Error("DATABASE_URL is required for PostgreSQL operations.");
  if (!globalThis.quotesPostgresPool) {
    globalThis.quotesPostgresPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
    });
  }
  return globalThis.quotesPostgresPool;
}

export function adminUiEnabled(): boolean {
  return process.env.NODE_ENV !== "production";
}
