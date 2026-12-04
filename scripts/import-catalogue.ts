import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import nextEnv from "@next/env";

import { importCatalogue } from "../lib/db/import.ts";
import { getPool } from "../lib/db/pool.ts";

nextEnv.loadEnvConfig(process.cwd());

const filename = process.argv[2];
if (!filename) {
  console.error("Usage: npm run db:import -- <catalogue.json>");
  process.exitCode = 2;
} else {
  const pool = getPool();
  try {
    const document: unknown = JSON.parse(await readFile(resolve(filename), "utf8"));
    console.log(JSON.stringify(await importCatalogue(pool, document), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
