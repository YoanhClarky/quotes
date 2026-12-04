import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

import { getPool } from "../lib/db/pool.ts";

nextEnv.loadEnvConfig(process.cwd());

const migrationUrls = [
  new URL("../db/migrations/001_catalogue.sql", import.meta.url),
  new URL("../db/migrations/002_theme_categories.sql", import.meta.url),
  new URL("../db/migrations/003_author_manga_category.sql", import.meta.url),
  new URL("../db/migrations/004_author_categories.sql", import.meta.url),
];
const pool = getPool();

try {
  for (const migrationUrl of migrationUrls) {
    const sql = await readFile(fileURLToPath(migrationUrl), "utf8");
    await pool.query(sql);
  }
  console.log("Database schema is ready.");
} finally {
  await pool.end();
}
