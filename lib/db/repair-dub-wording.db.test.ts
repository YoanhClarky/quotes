import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { runMigrations } from "./migrate.ts";
import { loadMigrations } from "./migrations.ts";
import { createTestSchema, TEST_DATABASE_URL } from "./testing.ts";

const skip = TEST_DATABASE_URL === undefined;
const url = () => TEST_DATABASE_URL as string;

const REPAIR = "011_repair_dub_wording.sql";
const CHECK = "Checked on https://en.wikiquote.org/wiki/Dragon_Ball.";

type Source = { title: { en: string }; reference: string };

async function seeded() {
  const all = await loadMigrations();
  const schema = await createTestSchema(url(), { migrate: false });
  // The database as it was before the repair: every migration but the last.
  await runMigrations(schema.pool, all.filter((migration) => migration.name !== REPAIR));
  await schema.pool.query(`INSERT INTO themes (slug, name, description, category) VALUES ('life', '{"en":"Life"}', '{"en":"x"}', 'general')`);
  await schema.pool.query(`INSERT INTO authors (slug, name, years, description, category) VALUES ('someone', '{"en":"Someone"}', '{"en":"?"}', '{"en":"x"}', 'manga')`);
  let counter = 0;
  const insert = (text: string, source: Source | null) =>
    schema.pool.query(
      `INSERT INTO quotes (id, original_text, original_language, author_slug, theme_slug, translations, source, status, content_hash)
       VALUES ($1, $2, 'en', 'someone', 'life', $3::jsonb, $4::jsonb, 'published', $5)`,
      [`q_${(counter++).toString(36).padStart(10, "0")}`, text, JSON.stringify({ en: text }), source === null ? null : JSON.stringify(source), createHash("sha256").update(text).digest("hex")],
    );
  const sourceOf = async (text: string) => (await schema.pool.query("SELECT source FROM quotes WHERE original_text = $1", [text])).rows[0].source as Source | null;
  return { all, schema, insert, sourceOf };
}

describe("migration 011: the dub wording of the seventh catalogue file", { skip }, () => {
  it("drops 'English dub' from the three works whose page does not say it, and touches nothing else", async () => {
    const { all, schema, insert, sourceOf } = await seeded();
    try {
      const dubbed = `anime, English dub, season 9, episode 24 (numbering of the Wikiquote page). ${CHECK}`;
      await insert("Goku line.", { title: { en: "Dragon Ball" }, reference: dubbed });
      await insert("Shinji line.", { title: { en: "Neon Genesis Evangelion" }, reference: dubbed.replace("Dragon_Ball", "Neon_Genesis_Evangelion") });
      await insert("Dio line.", { title: { en: "JoJo's Bizarre Adventure" }, reference: dubbed.replace("Dragon_Ball", "JoJo's_Bizarre_Adventure") });
      // The pages of these works do name the dub: their references stay as they are.
      await insert("Luffy line.", { title: { en: "One Piece" }, reference: dubbed.replace("Dragon_Ball", "One_Piece") });
      // Lines that are not the v7 wording, or were edited since: not touched.
      await insert("Film line.", { title: { en: "Neon Genesis Evangelion" }, reference: "film The End of Evangelion (1997), line listed under that title on the Wikiquote page. Checked on https://en.wikiquote.org/wiki/Neon_Genesis_Evangelion." });
      await insert("Edited line.", { title: { en: "Dragon Ball" }, reference: "anime, English dub, edited by hand" });
      await insert("No source.", null);

      const run = await runMigrations(schema.pool, all);
      assert.deepEqual(run.applied, [REPAIR]);

      assert.equal((await sourceOf("Goku line."))?.reference, `anime, season 9, episode 24 (numbering of the Wikiquote page). ${CHECK}`);
      assert.match((await sourceOf("Shinji line."))?.reference ?? "", /^anime, season 9, episode 24 /);
      assert.match((await sourceOf("Dio line."))?.reference ?? "", /^anime, season 9, episode 24 /);
      assert.equal((await sourceOf("Goku line."))?.title.en, "Dragon Ball", "the title is not touched");
      assert.match((await sourceOf("Luffy line."))?.reference ?? "", /^anime, English dub, /);
      assert.match((await sourceOf("Film line."))?.reference ?? "", /^film The End of Evangelion/);
      assert.equal((await sourceOf("Edited line."))?.reference, "anime, English dub, edited by hand");
      assert.equal(await sourceOf("No source."), null);
    } finally {
      await schema.drop();
    }
  });

  it("changes only the source: the rest of the row stays as it was, and a second run applies nothing", async () => {
    const { all, schema, insert } = await seeded();
    try {
      await insert("Goku line.", { title: { en: "Dragon Ball" }, reference: `anime, English dub, season 1, episode 13 (numbering of the Wikiquote page). ${CHECK}` });
      const columns = "id, original_text, author_slug, theme_slug, status, content_hash, translations, added_at, created_at";
      const before = (await schema.pool.query(`SELECT ${columns} FROM quotes`)).rows;
      await runMigrations(schema.pool, all);
      assert.deepEqual((await schema.pool.query(`SELECT ${columns} FROM quotes`)).rows, before);
      assert.deepEqual((await runMigrations(schema.pool, all)).applied, []);
    } finally {
      await schema.drop();
    }
  });

  it("repairs exactly the 14 lines of the real file that were imported with the old wording", async () => {
    const { all, schema, insert, sourceOf } = await seeded();
    try {
      const file = JSON.parse(readFileSync(new URL("../../data/catalogue-quotes.v7.json", import.meta.url), "utf8")) as { quotes: Array<{ text: string; source: Source }> };
      const works = new Set(["Dragon Ball", "Neon Genesis Evangelion", "JoJo's Bizarre Adventure"]);
      const wasDubbed: string[] = [];
      for (const quote of file.quotes) {
        // What the first import wrote: the same references with the dub wording the three works had.
        const wrote = works.has(quote.source.title.en) && quote.source.reference.startsWith("anime, ")
          ? { ...quote.source, reference: quote.source.reference.replace("anime, ", "anime, English dub, ") }
          : quote.source;
        if (wrote !== quote.source) wasDubbed.push(quote.text);
        await insert(quote.text, wrote);
      }
      assert.equal(wasDubbed.length, 14);

      await runMigrations(schema.pool, all);
      for (const quote of file.quotes) assert.deepEqual(await sourceOf(quote.text), quote.source, quote.text);
    } finally {
      await schema.drop();
    }
  });
});
