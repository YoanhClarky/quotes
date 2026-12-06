import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { CsvImportError, importCsv } from "./csv-import.ts";

const skip = TEST_DATABASE_URL === undefined;

describe("CSV import against PostgreSQL", { skip }, () => {
  let schema: TestSchema;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });

  beforeEach(async () => {
    await schema.pool.query("TRUNCATE quotes, authors, themes CASCADE");
    await schema.pool.query(
      `INSERT INTO themes (slug, name, description, category) VALUES
         ('wisdom', '{"en":"Wisdom","fr":"Sagesse"}', '{"en":"Wise words."}', 'philosophy-and-ethics'),
         ('courage', '{"en":"Courage","fr":"Courage"}', '{"en":"Being brave."}', 'emotions')`,
    );
    await schema.pool.query(
      `INSERT INTO authors (slug, name, years, description, category) VALUES
         ('albert-einstein', '{"en":"Albert Einstein","fr":"Albert Einstein"}', '{"en":"1879 to 1955"}', '{"en":"Physicist."}', 'science'),
         ('leo-tolstoy', '{"en":"Leo Tolstoy","fr":"Léon Tolstoï"}', '{"en":"1828 to 1910"}', '{"en":"Novelist."}', 'literature'),
         ('john-smith-historian', '{"en":"John Smith"}', '{"en":"1900 to 1970"}', '{"en":"One."}', 'history'),
         ('john-smith-poet', '{"en":"John Smith"}', '{"en":"1901 to 1971"}', '{"en":"Two."}', 'literature'),
         ('voltaire', '{"en":"Voltaire"}', '{"en":"1694 to 1778"}', '{"en":"Philosopher."}', 'philosophy'),
         ('aurelio-voltaire', '{"en":"Voltaire"}', '{"en":"1967 to"}', '{"en":"Musician."}', 'music')`,
    );
  });

  const count = async (table: string) => Number((await schema.pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count);
  const run = (lines: string[], options = {}) => importCsv(schema.pool, lines.join("\n"), { dryRun: false, ...options });

  it("imports quotes, finding authors and themes by name in any language, with accents and case ignored", async () => {
    const report = await run([
      "text,author,theme,language",
      '"Imagination is more important than knowledge.",Albert Einstein,wisdom,en',
      '"La vérité est simple.",LÉON TOLSTOÏ,Sagesse,fr',
      '"Courage, mon ami.",leo-tolstoy,courage,fr',
    ]);
    assert.equal(report.kind, "quotes");
    assert.equal(report.written, true);
    assert.deepEqual(report.result?.quotes, { inserted: 3, skipped: 0 });
    assert.equal(await count("quotes"), 3);
    const rows = await schema.pool.query("SELECT author_slug, theme_slug, original_language, status FROM quotes ORDER BY original_text");
    assert.deepEqual(
      rows.rows.map((row) => [row.author_slug, row.theme_slug, row.original_language, row.status]),
      [
        ["leo-tolstoy", "courage", "fr", "draft"],
        ["albert-einstein", "wisdom", "en", "draft"],
        ["leo-tolstoy", "wisdom", "fr", "draft"],
      ],
    );
  });

  it("a dry run reports exactly what would happen and writes nothing; running it for real then does just that", async () => {
    const lines = ["text,author,theme", "One,Albert Einstein,wisdom", "Two,Albert Einstein,wisdom"];
    const preview = await run(lines, { dryRun: true });
    assert.equal(preview.written, false);
    assert.deepEqual(preview.result?.quotes, { inserted: 2, skipped: 0 });
    assert.equal(await count("quotes"), 0);
    const real = await run(lines);
    assert.deepEqual(real.result?.quotes, { inserted: 2, skipped: 0 });
    assert.equal(await count("quotes"), 2);
  });

  it("importing the same file again adds nothing: quotes already there are skipped", async () => {
    const lines = ["text,author,theme", "One,Albert Einstein,wisdom", "Two,Albert Einstein,wisdom"];
    await run(lines);
    const again = await run(lines);
    assert.deepEqual(again.result?.quotes, { inserted: 0, skipped: 2 });
    assert.equal(await count("quotes"), 2);
  });

  it("treats the same text from the same author in the same language as one quote, however it is spaced or cased", async () => {
    const report = await run(["text,author,theme", "Hello  World,Albert Einstein,wisdom", "hello world,Albert Einstein,wisdom", "Hello World,Albert Einstein,courage"]);
    assert.equal(report.duplicatesInFile, 2);
    assert.deepEqual(report.result?.quotes, { inserted: 1, skipped: 0 });
    assert.equal(report.warnings.length, 2);
  });

  it("refuses the whole file when a line is wrong, and says which line and why", async () => {
    const report = await run(["text,author,theme", "Fine,Albert Einstein,wisdom", "Bad,Nobody Atall,wisdom", "Also bad,Albert Einstein,nothing"]);
    assert.equal(report.written, false);
    assert.equal(report.result, null);
    assert.equal(report.valid, 1);
    assert.equal(report.invalid, 2);
    assert.deepEqual(report.errors.map((error) => [error.line, error.column]), [[3, "author"], [4, "theme"]]);
    assert.equal(await count("quotes"), 0);
  });

  it("refuses a line whose accents were lost on the way (a ? stuck to a letter, or the replacement character), and says what to do", async () => {
    const replacement = String.fromCharCode(0xfffd);
    const lines = [
      "text,author,theme,translation_de,translation_fr",
      '"One",Albert Einstein,wisdom,"Zum Gl?ck","Bonne chance"',
      `"Two",Albert Einstein,wisdom,"Glück","Bonne ${replacement}hance"`,
      `"Th?ree",Albert Einstein,wisdom,"Glück","Bonne chance"`,
      '"Four. Is it real?",Albert Einstein,wisdom,"Ist es echt?","Est-ce réel ?"',
    ];
    const report = await run(lines);
    assert.equal(report.written, false);
    assert.equal(report.valid, 1, "a real question mark is not a damaged text");
    assert.deepEqual(report.errors.map((error) => [error.line, error.column]), [[2, "translation_de"], [3, "translation_fr"], [4, "text"]]);
    assert.match(report.errors[0].message, /« \? ».*UTF-8/);
    assert.match(report.errors[1].message, /remplacement.*UTF-8/);
    assert.equal(await count("quotes"), 0);

    const partial = await run(lines, { skipInvalid: true });
    assert.deepEqual(partial.result?.quotes, { inserted: 1, skipped: 0 });
    assert.equal((await schema.pool.query("SELECT original_text FROM quotes")).rows[0].original_text, "Four. Is it real?");
  });

  it("imports the good lines when asked to skip the bad ones", async () => {
    const report = await run(["text,author,theme", "Fine,Albert Einstein,wisdom", "Bad,Nobody Atall,wisdom"], { skipInvalid: true });
    assert.equal(report.written, true);
    assert.deepEqual(report.result?.quotes, { inserted: 1, skipped: 0 });
    assert.equal(report.invalid, 1);
    assert.equal(await count("quotes"), 1);
  });

  it("groups unknown authors, counts their lines, and suggests the close ones", async () => {
    const report = await run([
      "text,author,theme",
      "A,Albert Einstien,wisdom",
      "B,Albert Einstien,wisdom",
      "C,Leo Tolstoi,wisdom",
      "D,Zzzzzz Qqqqqq,wisdom",
    ]);
    const einstien = report.unknownAuthors.find((entry) => entry.value === "Albert Einstien");
    assert.equal(einstien?.rows, 2);
    assert.equal(einstien?.firstLine, 2);
    assert.deepEqual(einstien?.suggestions, ["Albert Einstein (albert-einstein)"]);
    assert.deepEqual(report.unknownAuthors.find((entry) => entry.value === "Leo Tolstoi")?.suggestions, ["Leo Tolstoy (leo-tolstoy)"]);
    assert.deepEqual(report.unknownAuthors.find((entry) => entry.value === "Zzzzzz Qqqqqq")?.suggestions, []);
  });

  it("will not guess between two authors with the same name", async () => {
    const report = await run(["text,author,theme", "A,John Smith,wisdom", "B,john-smith-poet,wisdom"]);
    assert.equal(report.invalid, 1);
    assert.match(report.errors[0].message, /Plusieurs auteurs.*john-smith-historian, john-smith-poet/);
    assert.equal(report.valid, 1);
  });

  it("reads a famous name as the author whose slug it is, once warned, and imports it", async () => {
    const report = await run(["text,author,theme", "One,Voltaire,wisdom", "Two,Voltaire,wisdom", "Three,aurelio-voltaire,wisdom"]);
    assert.equal(report.written, true, JSON.stringify(report.errors));
    const rows = await schema.pool.query("SELECT author_slug, count(*)::int AS total FROM quotes GROUP BY author_slug ORDER BY author_slug");
    assert.deepEqual(rows.rows.map((row) => [row.author_slug, row.total]), [["aurelio-voltaire", 1], ["voltaire", 2]]);
    assert.equal(report.warnings.length, 1);
    assert.match(report.warnings[0].message, /« Voltaire » est lu comme l'auteur « voltaire ».*aurelio-voltaire/);
  });

  it("reads a French spreadsheet export: semicolons, French column names and words, dd/mm/yyyy dates", async () => {
    const report = await run([
      "Citation;Auteur;Thème;Langue;Statut;Date;Traduction FR;Source;Référence",
      "The only way out is through.;Albert Einstein;Sagesse;anglais;publié;03/12/2024;La seule issue est de traverser.;Letters;p. 12",
    ]);
    assert.equal(report.delimiter, ";");
    assert.equal(report.written, true, JSON.stringify(report.errors));
    const row = (await schema.pool.query("SELECT * FROM quotes")).rows[0];
    assert.equal(row.original_language, "en");
    assert.equal(row.status, "published");
    assert.equal(row.added_at, "2024-12-03");
    assert.deepEqual(row.translations, { fr: "La seule issue est de traverser." });
    assert.deepEqual(row.source, { title: { en: "Letters" }, reference: "p. 12" });
  });

  it("uses the defaults from the form for lines that give no language or status", async () => {
    await run(["text,author,theme", "Sans langue,Albert Einstein,wisdom"], { defaultLanguage: "fr", defaultStatus: "published" });
    const row = (await schema.pool.query("SELECT original_language, status FROM quotes")).rows[0];
    assert.deepEqual([row.original_language, row.status], ["fr", "published"]);
  });

  it("explains a line with too many columns: an unquoted comma", async () => {
    const report = await run(["text,author,theme", "Well, this is wrong,Albert Einstein,wisdom"]);
    assert.equal(report.written, false);
    assert.match(report.errors[0].message, /colonnes au lieu de 3.*guillemets/);
  });

  it("reports invalid values by column: language, status, date, empty text", async () => {
    const report = await run([
      "text,author,theme,language,status,added_at",
      ",Albert Einstein,wisdom,en,draft,",
      "x,Albert Einstein,wisdom,e1,draft,",
      "x,Albert Einstein,wisdom,en,archived,",
      "x,Albert Einstein,wisdom,en,draft,2025-02-30",
    ]);
    assert.deepEqual(report.errors.map((error) => error.column), ["text", "language", "status", "added_at"]);
  });

  it("ignores columns it does not know and says so", async () => {
    const report = await run(["text,author,theme,notes", "Hi,Albert Einstein,wisdom,private"]);
    assert.deepEqual(report.ignoredColumns, ["notes"]);
    assert.equal(report.written, true);
  });

  it("refuses a file with a missing required column, or two columns for one thing, or an unrecognisable one", async () => {
    await assert.rejects(run(["text,theme", "Hi,wisdom"]), (error: unknown) => error instanceof CsvImportError && /author \(ou auteur\)/.test(error.message));
    await assert.rejects(run(["text,texte,author,theme", "a,b,Albert Einstein,wisdom"]), /même chose/);
    await assert.rejects(run(["foo,bar", "1,2"]), /reconnaître/);
    await assert.rejects(run(["text,author,theme", "x,y,z"], { defaultLanguage: "english-ish!" }), /langue par défaut/);
  });

  it("imports authors, and refuses a homonym or a slug that belongs to somebody else", async () => {
    const report = await run([
      "slug,name_en,name_fr,years_en,description_en,category",
      "marie-curie,Marie Curie,Marie Curie,1867 to 1934,Physicist and chemist.,science",
      ",Ada Lovelace,,1815 to 1852,Mathematician.,science",
      "albert-einstein,Albert Einstein,,1879 to 1955,Already here.,science",
      "leo-tolstoy,Somebody Else,,1900 to 1990,Slug clash.,literature",
      "another-einstein,Albert Einstein,,1879 to 1955,A second Einstein.,science",
    ]);
    assert.equal(report.kind, "authors");
    assert.equal(report.written, false);
    assert.deepEqual(report.errors.map((error) => [error.line, error.column]), [[5, "slug"], [6, "name_en"]]);
    const skipped = await run(
      [
        "slug,name_en,name_fr,years_en,description_en,category",
        "marie-curie,Marie Curie,Marie Curie,1867 to 1934,Physicist and chemist.,science",
        ",Ada Lovelace,,1815 to 1852,Mathematician.,science",
        "albert-einstein,Albert Einstein,,1879 to 1955,Already here.,science",
      ],
    );
    assert.deepEqual(skipped.result?.authors, { inserted: 2, skipped: 1 });
    const ada = (await schema.pool.query("SELECT slug FROM authors WHERE slug = 'ada-lovelace'")).rowCount;
    assert.equal(ada, 1);
  });

  it("validates author categories", async () => {
    const report = await run(["name_en,years_en,description_en,category", "X Y,1900 to 1950,Someone.,not-a-category"]);
    assert.equal(report.errors[0].column, "category");
    assert.match(report.errors[0].message, /fiction/);
  });

  it("imports themes with a default category", async () => {
    const report = await run(["name_en,name_fr,description_en,description_fr", "Patience,Patience,Waiting well.,Bien attendre."]);
    assert.equal(report.kind, "themes");
    assert.deepEqual(report.result?.themes, { inserted: 1, skipped: 0 });
    const row = (await schema.pool.query("SELECT slug, name, category FROM themes WHERE slug = 'patience'")).rows[0];
    assert.deepEqual(row.name, { en: "Patience", fr: "Patience" });
    assert.equal(row.category, "general");
  });

  describe("quotes that repeat one already there in other words", () => {
    const seed = () => run(["text,author,theme,translation_fr", '"Know thyself.",Albert Einstein,wisdom,"Connais-toi toi-même."']);

    it("skips a line that differs only by punctuation, and says which quote it repeats", async () => {
      await seed();
      const report = await run(["text,author,theme", '"Know thyself!",Albert Einstein,wisdom']);
      const stored = (await schema.pool.query("SELECT id FROM quotes")).rows[0].id;
      assert.equal(report.variantsInDatabase, 1);
      assert.equal(report.valid, 0);
      assert.equal(report.result, null);
      assert.deepEqual(report.variants, [{ line: 2, existingId: stored, relation: "same" }]);
      assert.match(report.warnings[0].message, new RegExp(`${stored}.*ponctuation près`));
      assert.equal(await count("quotes"), 1);
    });

    it("skips a line whose text is already the translation of one of the author's quotes", async () => {
      await seed();
      const report = await run(["text,author,theme,language", '"Connais toi toi meme",Albert Einstein,wisdom,fr']);
      assert.equal(report.variantsInDatabase, 1);
      assert.equal(report.variants[0].relation, "translation");
      assert.equal(report.variants[0].locale, "fr");
      assert.match(report.warnings[0].message, /traduction \(fr\)/);
      assert.equal(await count("quotes"), 1);
    });

    it("adds them anyway when asked", async () => {
      await seed();
      const report = await run(["text,author,theme", '"Know thyself!",Albert Einstein,wisdom'], { allowVariants: true });
      assert.equal(report.variantsInDatabase, 0);
      assert.deepEqual(report.result?.quotes, { inserted: 1, skipped: 0 });
      assert.equal(await count("quotes"), 2);
    });

    it("leaves an exact duplicate to the database, which counts it as already present (not as a variant)", async () => {
      await seed();
      const report = await run(["text,author,theme", '"  KNOW thyself. ",Albert Einstein,wisdom']);
      assert.equal(report.variantsInDatabase, 0);
      assert.deepEqual(report.result?.quotes, { inserted: 0, skipped: 1 });
    });

    it("catches two lines of one file that differ only by punctuation, keeping the first", async () => {
      const report = await run(["text,author,theme", '"Hello, world.",Albert Einstein,wisdom', '"hello world",Albert Einstein,wisdom', '"Hello world!!",Leo Tolstoy,wisdom']);
      assert.equal(report.variantsInFile, 1);
      assert.equal(report.valid, 2, "the same words under another author are not a repeat");
      assert.deepEqual(report.result?.quotes, { inserted: 2, skipped: 0 });
    });

    it("only compares with the same author and the same language", async () => {
      await seed();
      const report = await run(["text,author,theme,language", '"Know thyself!",Leo Tolstoy,wisdom,en', '"Know thyself!",Albert Einstein,wisdom,de']);
      assert.equal(report.variantsInDatabase, 0);
      assert.deepEqual(report.result?.quotes, { inserted: 2, skipped: 0 });
    });
  });

  it("imports thousands of quotes in a few seconds, in one transaction", async () => {
    const lines = ["text,author,theme,translation_fr"];
    for (let index = 0; index < 20_000; index++) {
      lines.push(`"Une citation numéro ${index}, assez longue pour ressembler à une vraie citation.",${index % 2 ? "Albert Einstein" : "leo-tolstoy"},${index % 3 ? "wisdom" : "Courage"},"Traduction ${index}"`);
    }
    const started = performance.now();
    const report = await run(lines);
    const elapsed = performance.now() - started;
    assert.deepEqual(report.result?.quotes, { inserted: 20_000, skipped: 0 });
    assert.equal(await count("quotes"), 20_000);
    // A generous ceiling: this only has to catch a real regression. The time itself depends on the database's disk and on what else the machine is doing (2 to 8 seconds here).
    assert.ok(elapsed < 60_000, `took ${Math.round(elapsed)} ms`);
    console.log(`      20,000 quotes: parsed, resolved and written in ${Math.round(elapsed)} ms`);

    const again = await run(lines);
    assert.deepEqual(again.result?.quotes, { inserted: 0, skipped: 20_000 });
  });
});

describe("dates read from PostgreSQL", { skip }, () => {
  it("come back as the calendar day that was stored, whatever the server's time zone", async () => {
    const schema = await createTestSchema(TEST_DATABASE_URL as string);
    try {
      await schema.pool.query("CREATE TABLE day_check (d date)");
      await schema.pool.query("INSERT INTO day_check VALUES ('2024-12-03'), ('2024-01-01'), ('2024-06-30')");
      const rows = await schema.pool.query("SELECT d FROM day_check ORDER BY d");
      assert.deepEqual(rows.rows.map((row) => row.d), ["2024-01-01", "2024-06-30", "2024-12-03"]);
    } finally {
      await schema.drop();
    }
  });
});
