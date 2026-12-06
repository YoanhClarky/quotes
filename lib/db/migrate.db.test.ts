import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MigrationError, runMigrations, type Migration } from "./migrate.ts";
import { loadMigrations } from "./migrations.ts";
import { createTestSchema, TEST_DATABASE_URL } from "./testing.ts";

const skip = TEST_DATABASE_URL === undefined;
const url = () => TEST_DATABASE_URL as string;

/** An author in one of the twelve categories that migration 004 added: what a real catalogue holds. */
const WIDE_AUTHOR = `INSERT INTO authors (slug, name, years, description, category)
  VALUES ('some-myth', '{"en":"Some Myth"}', '{"en":"?"}', '{"en":"x"}', 'mythology')`;

async function constraintDefinition(pool: import("pg").Pool): Promise<string> {
  const result = await pool.query("SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'authors_category_check' AND conrelid = to_regclass('authors')");
  return result.rows[0].definition;
}

describe("migrations against PostgreSQL", { skip }, () => {
  it("applies every file to an empty database, and a second run applies nothing", async () => {
    const all = await loadMigrations();
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      const first = await runMigrations(schema.pool, all);
      assert.deepEqual(first.applied, all.map((migration) => migration.name));
      assert.deepEqual(first.baselined, []);
      const second = await runMigrations(schema.pool, all);
      assert.deepEqual(second.applied, []);
      assert.deepEqual(second.alreadyApplied, all.map((migration) => migration.name));
      const recorded = await schema.pool.query("SELECT name FROM schema_migrations ORDER BY name");
      assert.equal(recorded.rowCount, all.length);
    } finally {
      await schema.drop();
    }
  });

  it("can be run again on a database that holds data (the case that failed: 003 would narrow the check below what authors already use)", async () => {
    const all = await loadMigrations();
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      await runMigrations(schema.pool, all);
      await schema.pool.query(WIDE_AUTHOR);
      const again = await runMigrations(schema.pool, all);
      assert.deepEqual(again.applied, []);
      assert.match(await constraintDefinition(schema.pool), /mythology/);
      assert.equal((await schema.pool.query("SELECT count(*)::int AS total FROM authors")).rows[0].total, 1);
    } finally {
      await schema.drop();
    }
  });

  it("recognises a database made before migrations were recorded: nothing is replayed, only what is missing is applied", async () => {
    const all = await loadMigrations();
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      // How the real database got here: the first four files run by hand, then data loaded.
      for (const migration of all.slice(0, 4)) await schema.pool.query(migration.sql);
      await schema.pool.query(WIDE_AUTHOR);

      // The old way of replaying 003 fails on this data, which is the bug being fixed.
      await assert.rejects(schema.pool.query(all[2].sql), /authors_category_check/);

      const report = await runMigrations(schema.pool, all);
      assert.deepEqual(report.baselined, all.slice(0, 4).map((migration) => migration.name));
      assert.deepEqual(report.applied, all.slice(4).map((migration) => migration.name));
      assert.match(await constraintDefinition(schema.pool), /mythology/);
      assert.ok((await schema.pool.query("SELECT to_regclass('admin_users') AS found")).rows[0].found);
      assert.equal((await schema.pool.query("SELECT count(*)::int AS total FROM authors")).rows[0].total, 1);
    } finally {
      await schema.drop();
    }
  });

  it("credits a half-migrated database only with what it has, and gives it the rest", async () => {
    const all = await loadMigrations();
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      for (const migration of all.slice(0, 2)) await schema.pool.query(migration.sql);
      const report = await runMigrations(schema.pool, all);
      assert.deepEqual(report.baselined, ["001_catalogue.sql", "002_theme_categories.sql"]);
      assert.deepEqual(report.applied, all.slice(2).map((migration) => migration.name));
      assert.match(await constraintDefinition(schema.pool), /mythology/);
    } finally {
      await schema.drop();
    }
  });

  it("a failing migration is undone whole, is not recorded, and stops the run; fixed, the run continues from it", async () => {
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      const good: Migration[] = [
        { name: "a.sql", sql: "CREATE TABLE step_a (x int)" },
        { name: "b.sql", sql: "CREATE TABLE step_b (x int); SELECT 1 / 0;" },
        { name: "c.sql", sql: "CREATE TABLE step_c (x int)" },
      ];
      await assert.rejects(runMigrations(schema.pool, good), (error: unknown) => error instanceof MigrationError && error.migration === "b.sql" && /division by zero/.test(error.message));
      const tables = await schema.pool.query("SELECT to_regclass('step_a') AS a, to_regclass('step_b') AS b, to_regclass('step_c') AS c");
      assert.ok(tables.rows[0].a);
      assert.equal(tables.rows[0].b, null, "the half of b that ran was rolled back");
      assert.equal(tables.rows[0].c, null, "c never ran");
      assert.deepEqual((await schema.pool.query("SELECT name FROM schema_migrations ORDER BY name")).rows.map((row) => row.name), ["a.sql"]);

      const fixed = [good[0], { name: "b.sql", sql: "CREATE TABLE step_b (x int)" }, good[2]];
      const report = await runMigrations(schema.pool, fixed);
      assert.deepEqual(report.applied, ["b.sql", "c.sql"]);
      assert.deepEqual(report.alreadyApplied, ["a.sql"]);
    } finally {
      await schema.drop();
    }
  });

  it("two runs at once do not collide: one applies, the other finds it done", async () => {
    const all = await loadMigrations();
    const schema = await createTestSchema(url(), { migrate: false });
    try {
      const [one, two] = await Promise.all([runMigrations(schema.pool, all), runMigrations(schema.pool, all)]);
      assert.equal(one.applied.length + two.applied.length, all.length);
      assert.ok(one.applied.length === 0 || two.applied.length === 0);
    } finally {
      await schema.drop();
    }
  });
});
