import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { runMigrations } from "./migrate.ts";
import { loadMigrations } from "./migrations.ts";
import { createTestSchema, TEST_DATABASE_URL } from "./testing.ts";

const skip = TEST_DATABASE_URL === undefined;
const url = () => TEST_DATABASE_URL as string;

const REPAIR = "008_repair_accents.sql";

// Three of the quotes of the damaged file, as the first import wrote them.
const AUSTEN = "It is what we happily have never known any thing of; but it must be a life of misery.";
const DAMAGED = {
  fr: "C?est heureusement quelque chose que nous n?avons jamais connu ; mais cela doit ?tre une vie de mis?re.",
  de: "Zum Gl?ck haben wir so etwas nie kennengelernt; doch es muss ein Leben voller Elend sein.",
  pt: "Felizmente, nunca conhecemos algo assim; mas deve ser uma vida de sofrimento.", // no accent lost in this one
};
const REPAIRED = {
  fr: "C’est heureusement quelque chose que nous n’avons jamais connu ; mais cela doit être une vie de misère.",
  de: "Zum Glück haben wir so etwas nie kennengelernt; doch es muss ein Leben voller Elend sein.",
};

async function seeded() {
  const all = await loadMigrations();
  const schema = await createTestSchema(url(), { migrate: false });
  // The database as it was before the repair: every migration but the last.
  await runMigrations(schema.pool, all.filter((migration) => migration.name !== REPAIR));
  await schema.pool.query(`INSERT INTO themes (slug, name, description, category) VALUES ('life', '{"en":"Life"}', '{"en":"x"}', 'general')`);
  await schema.pool.query(`INSERT INTO authors (slug, name, years, description, category) VALUES
    ('jane-austen', '{"en":"Jane Austen"}', '{"en":"1775-1817"}', '{"en":"x"}', 'literature'),
    ('someone-else', '{"en":"Someone Else"}', '{"en":"1800-1900"}', '{"en":"x"}', 'literature')`);
  const insert = (id: string, author: string, text: string, translations: Record<string, string>, hash: string) =>
    schema.pool.query(
      `INSERT INTO quotes (id, original_text, original_language, author_slug, theme_slug, translations, status, content_hash)
       VALUES ($1, $2, 'en', $3, 'life', $4::jsonb, 'published', $5)`,
      [id, text, author, JSON.stringify(translations), createHash("sha256").update(hash).digest("hex")],
    );
  return { all, schema, insert };
}

const translations = async (schema: { pool: import("pg").Pool }, id: string) =>
  (await schema.pool.query("SELECT translations FROM quotes WHERE id = $1", [id])).rows[0].translations as Record<string, string>;

describe("migration 008: the accents of the third catalogue file", { skip }, () => {
  it("repairs the damaged translations of the quotes it knows, and nothing else", async () => {
    const { all, schema, insert } = await seeded();
    try {
      await insert("q_aaaaaaaaaa", "jane-austen", AUSTEN, { en: AUSTEN, ...DAMAGED }, "a");
      // The same text under another author is another quote: its damaged translation is not this file's business.
      await insert("q_bbbbbbbbbb", "someone-else", AUSTEN, { en: AUSTEN, fr: DAMAGED.fr }, "b");
      // A quote that was edited since: not the damaged text any more, so not touched.
      await insert("q_cccccccccc", "jane-austen", "Another one.", { en: "Another one.", fr: "Une autre ? la main." }, "c");

      const run = await runMigrations(schema.pool, all);
      assert.deepEqual(run.applied, [REPAIR]);

      const fixed = await translations(schema, "q_aaaaaaaaaa");
      assert.equal(fixed.fr, REPAIRED.fr);
      assert.equal(fixed.de, REPAIRED.de);
      assert.equal(fixed.pt, DAMAGED.pt, "a translation that lost nothing is left as it is");
      assert.equal(fixed.en, AUSTEN);
      assert.equal((await translations(schema, "q_bbbbbbbbbb")).fr, DAMAGED.fr, "another author's quote is not touched");
      assert.equal((await translations(schema, "q_cccccccccc")).fr, "Une autre ? la main.", "an edited translation is not touched");
    } finally {
      await schema.drop();
    }
  });

  it("changes only the translations: the rest of the row, and the other languages, stay as they were", async () => {
    const { all, schema, insert } = await seeded();
    try {
      await insert("q_aaaaaaaaaa", "jane-austen", AUSTEN, { en: AUSTEN, fr: DAMAGED.fr, zh: "这是我们幸运地从未了解的事。", ar: "هذا ما لم نعرفه بحمد الله." }, "a");
      const before = (await schema.pool.query("SELECT original_text, author_slug, theme_slug, status, content_hash, added_at, created_at, source FROM quotes WHERE id = 'q_aaaaaaaaaa'")).rows[0];
      await runMigrations(schema.pool, all);
      const after = (await schema.pool.query("SELECT original_text, author_slug, theme_slug, status, content_hash, added_at, created_at, source FROM quotes WHERE id = 'q_aaaaaaaaaa'")).rows[0];
      assert.deepEqual(after, before);
      const row = await translations(schema, "q_aaaaaaaaaa");
      assert.equal(row.fr, REPAIRED.fr);
      assert.equal(row.zh, "这是我们幸运地从未了解的事。");
      assert.equal(row.ar, "هذا ما لم نعرفه بحمد الله.");
    } finally {
      await schema.drop();
    }
  });

  it("is safe to run on a database with none of these quotes, and a second time", async () => {
    const { all, schema, insert } = await seeded();
    try {
      await insert("q_dddddddddd", "jane-austen", "Not in the file.", { en: "Not in the file.", fr: "Pas dans le fichier ? coup s?r." }, "d");
      await runMigrations(schema.pool, all);
      assert.equal((await translations(schema, "q_dddddddddd")).fr, "Pas dans le fichier ? coup s?r.");
      await insert("q_eeeeeeeeee", "jane-austen", AUSTEN.replace("It is", "It was"), { fr: "x" }, "e");
      assert.deepEqual((await runMigrations(schema.pool, all)).applied, []);
    } finally {
      await schema.drop();
    }
  });

  it("repairs all 303 translations of the real file, to exactly the text the repaired file holds", async () => {
    const { all, schema, insert } = await seeded();
    try {
      const sql = readFileSync(new URL("../../db/migrations/" + REPAIR, import.meta.url), "utf8");
      const file = JSON.parse(readFileSync(new URL("../../data/catalogue-quotes.v3.json", import.meta.url), "utf8")) as {
        quotes: Array<{ text: string; author: string; translations: Record<string, string> }>;
      };
      const tuples = [...sql.matchAll(/\(\$t\$([^$]*)\$t\$, \$t\$([^$]*)\$t\$, \$t\$([^$]*)\$t\$, \$t\$([^$]*)\$t\$\)/g)].map(([, author, text, was, now]) => ({ author, text, was, now }));
      assert.equal(tuples.length, 303);

      // Each tuple against the repaired file: the same quote, the repaired text there, and a damaged text that differs only where it has a "?".
      const rows = new Map<string, { author: string; text: string; damaged: Record<string, string>; repaired: Record<string, string> }>();
      for (const { author, text, was, now } of tuples) {
        const quote = file.quotes.find((candidate) => candidate.author === author && candidate.text === text);
        assert.ok(quote, `${author}: ${text.slice(0, 40)} is in the file`);
        const lang = Object.keys(quote.translations).find((key) => quote.translations[key] === now);
        assert.ok(lang, `the repaired file holds: ${now}`);
        assert.ok(was.includes("?") && !now.includes("?"));
        const before = Array.from(was);
        const after = Array.from(now);
        assert.equal(before.length, after.length, "each question mark stands for exactly one character");
        assert.ok(before.every((char, at) => char === "?" || char === after[at]), "only the question marks change");
        const row = rows.get(`${author}
${text}`) ?? { author, text, damaged: {}, repaired: {} };
        row.damaged[lang] = was;
        row.repaired[lang] = now;
        rows.set(`${author}
${text}`, row);
      }

      for (const slug of new Set(tuples.map((tuple) => tuple.author))) {
        await schema.pool.query(`INSERT INTO authors (slug, name, years, description, category) VALUES ($1, '{"en":"X"}', '{"en":"1"}', '{"en":"x"}', 'literature') ON CONFLICT DO NOTHING`, [slug]);
      }
      const ids = new Map<string, string>();
      let index = 0;
      for (const [key, row] of rows) {
        const id = `q_${(index++).toString(36).padStart(10, "0")}`;
        ids.set(key, id);
        await insert(id, row.author, row.text, { en: row.text, ...row.damaged }, `hash${index}`);
      }
      assert.deepEqual((await runMigrations(schema.pool, all)).applied, [REPAIR]);

      let repaired = 0;
      for (const [key, row] of rows) {
        const now = await translations(schema, ids.get(key) as string);
        for (const [lang, expected] of Object.entries(row.repaired)) {
          assert.equal(now[lang], expected, `${lang}: ${row.text.slice(0, 40)}`);
          repaired++;
        }
        assert.equal(now.en, row.text);
      }
      assert.equal(repaired, 303);
      const left = await schema.pool.query("SELECT count(*)::int AS total FROM quotes q WHERE EXISTS (SELECT 1 FROM jsonb_each_text(q.translations) t WHERE t.value ~ '[^ ]\\?[A-Za-z]')");
      assert.equal(left.rows[0].total, 0, "no translation keeps a question mark inside a word");
    } finally {
      await schema.drop();
    }
  });
});
