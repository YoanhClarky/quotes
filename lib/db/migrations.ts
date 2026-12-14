import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import type { Migration } from "./migrate.ts";

/**
 * The migrations, in the order they run. `npm run db:migrate` applies the ones the database has
 * not recorded yet (lib/db/migrate.ts), so it can be run at every deploy. A migration that has
 * been applied anywhere is never edited: add the next file here instead.
 */
export const MIGRATION_FILES = [
  "001_catalogue.sql",
  "002_theme_categories.sql",
  "003_author_manga_category.sql",
  "004_author_categories.sql",
  "005_admin.sql",
  "006_accounts.sql",
  "007_image_guards.sql",
  "008_repair_accents.sql",
  "009_reviews.sql",
  "010_visual_events.sql",
  "011_repair_dub_wording.sql",
] as const;

export function migrationUrl(file: string): URL {
  return new URL(`../../db/migrations/${file}`, import.meta.url);
}

export async function loadMigrations(): Promise<Migration[]> {
  return Promise.all(MIGRATION_FILES.map(async (name) => ({ name, sql: await readFile(fileURLToPath(migrationUrl(name)), "utf8") })));
}
