import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The owner's URL has no business in the `.env` the website reads: Next loads that file into the running site, which would then
 * hold the very credentials the second role exists to keep from it. So the commands that need the owner (`db:migrate`,
 * `db:roles`) also read `MIGRATION_DATABASE_URL` from `.env.migration`, a file Next never loads, or from the shell.
 * Only that one name is taken from it, and never over a value already set.
 */
export function loadMigrationEnv(directory: string = process.cwd()): void {
  if (process.env.MIGRATION_DATABASE_URL?.trim()) return;
  const file = path.join(directory, ".env.migration");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?MIGRATION_DATABASE_URL\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = match[1].replace(/^(["'])(.*)\1$/, "$2");
    if (value) process.env.MIGRATION_DATABASE_URL = value;
    return;
  }
}
