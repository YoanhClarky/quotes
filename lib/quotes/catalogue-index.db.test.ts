import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createAuthor, createQuote, createTheme, type QuoteInput } from "../admin/catalogue.ts";
import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { postgresQuoteRepository } from "../db/repository.ts";

const skip = TEST_DATABASE_URL === undefined;

const quote = (overrides: Partial<QuoteInput>): QuoteInput => ({
  text: "Know thyself.",
  language: "en",
  author: "socrates",
  theme: "wisdom",
  translations: {},
  source: null,
  addedAt: "2026-12-01",
  status: "published",
  ...overrides,
});

describe("what the sitemap reads from PostgreSQL (catalogueIndex)", { skip }, () => {
  let schema: TestSchema;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
    // The repository reads the application's shared pool: point it at the throw-away schema.
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    globalThis.quotesPostgresPool = schema.pool;
  });
  after(async () => {
    globalThis.quotesPostgresPool = undefined;
    await schema.drop();
  });

  beforeEach(async () => {
    const db = schema.pool;
    await db.query("TRUNCATE quotes, authors, themes CASCADE");
    await createTheme(db, { slug: "wisdom", name: { en: "Wisdom" }, description: { en: "Wise words." }, category: "philosophy-and-ethics" });
    await createTheme(db, { slug: "courage", name: { en: "Courage" }, description: { en: "Being brave." }, category: "emotions" });
    await createAuthor(db, { slug: "socrates", name: { en: "Socrates" }, years: { en: "470 to 399 BC" }, description: { en: "Philosopher." }, category: "philosophy" });
    await createAuthor(db, { slug: "ada-lovelace", name: { en: "Ada Lovelace" }, years: { en: "1815 to 1852" }, description: { en: "Mathematician." }, category: "science" });
  });

  it("lists only published, real quotes, newest first, with their day", async () => {
    const older = await createQuote(schema.pool, quote({ text: "Older.", addedAt: "2026-12-01" }));
    const newer = await createQuote(schema.pool, quote({ text: "Newer.", addedAt: "2026-12-05" }));
    await createQuote(schema.pool, quote({ text: "A draft.", status: "draft", addedAt: "2026-12-09" }));
    await createQuote(schema.pool, quote({ text: "Archived.", status: "archived", addedAt: "2026-12-09" }));
    const demo = await createQuote(schema.pool, quote({ text: "Demo.", addedAt: "2026-12-09" }));
    await schema.pool.query("UPDATE quotes SET is_demo = true WHERE id = $1", [demo]);

    const index = await postgresQuoteRepository.catalogueIndex();
    assert.deepEqual(index.quotes, [
      { id: newer, addedAt: "2026-12-05" },
      { id: older, addedAt: "2026-12-01" },
    ]);
  });

  it("counts the real quotes of each author and each topic, with the day of the newest", async () => {
    await createQuote(schema.pool, quote({ text: "One.", author: "socrates", theme: "wisdom", addedAt: "2026-12-01" }));
    await createQuote(schema.pool, quote({ text: "Two.", author: "socrates", theme: "courage", addedAt: "2026-12-04" }));
    await createQuote(schema.pool, quote({ text: "Three.", author: "ada-lovelace", theme: "wisdom", addedAt: "2026-12-03" }));
    await createQuote(schema.pool, quote({ text: "Draft.", author: "ada-lovelace", theme: "courage", status: "draft", addedAt: "2026-12-10" }));

    const index = await postgresQuoteRepository.catalogueIndex();
    assert.deepEqual(index.authors, [
      { slug: "ada-lovelace", quoteCount: 1, lastAdded: "2026-12-03" },
      { slug: "socrates", quoteCount: 2, lastAdded: "2026-12-04" },
    ]);
    assert.deepEqual(index.themes, [
      { slug: "courage", quoteCount: 1, lastAdded: "2026-12-04" },
      { slug: "wisdom", quoteCount: 2, lastAdded: "2026-12-03" },
    ]);
  });

  it("does not list an author or a topic that has no real published quote", async () => {
    await createQuote(schema.pool, quote({ text: "Only a draft.", status: "draft" }));
    assert.deepEqual(await postgresQuoteRepository.catalogueIndex(), { quotes: [], authors: [], themes: [] });
  });

  it("gives days as plain calendar dates, the same whatever the server's time zone", async () => {
    await createQuote(schema.pool, quote({ text: "Late.", addedAt: "2026-12-31" }));
    const [first] = (await postgresQuoteRepository.catalogueIndex()).quotes;
    assert.equal(first.addedAt, "2026-12-31");
  });
});
