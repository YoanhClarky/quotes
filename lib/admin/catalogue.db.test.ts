import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import {
  CatalogueError,
  createAuthor,
  createQuote,
  createTheme,
  dashboardStats,
  deleteAuthor,
  deleteQuotes,
  deleteTheme,
  getAuthor,
  getQuote,
  getTheme,
  likePattern,
  listAuthors,
  listQuotes,
  listThemes,
  lookup,
  setQuoteStatus,
  updateAuthor,
  updateQuote,
  updateTheme,
  type QuoteInput,
} from "./catalogue.ts";
import { recordAudit } from "./store.ts";

const skip = TEST_DATABASE_URL === undefined;

const quote = (overrides: Partial<QuoteInput> = {}): QuoteInput => ({
  text: "Know thyself.",
  language: "en",
  author: "socrates",
  theme: "wisdom",
  translations: {},
  source: null,
  addedAt: null,
  status: "draft",
  ...overrides,
});

describe("catalogue administration against PostgreSQL", { skip }, () => {
  let schema: TestSchema;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });

  beforeEach(async () => {
    const db = schema.pool;
    await db.query("TRUNCATE quotes, authors, themes, admin_audit_log CASCADE");
    await createTheme(db, { slug: "wisdom", name: { en: "Wisdom", fr: "Sagesse" }, description: { en: "Wise words." }, category: "philosophy-and-ethics" });
    await createTheme(db, { slug: "courage", name: { en: "Courage" }, description: { en: "Being brave." }, category: "emotions" });
    await createAuthor(db, { slug: "socrates", name: { en: "Socrates", fr: "Socrate" }, years: { en: "470 to 399 BC" }, description: { en: "Philosopher." }, category: "philosophy" });
    await createAuthor(db, { slug: "ada-lovelace", name: { en: "Ada Lovelace" }, years: { en: "1815 to 1852" }, description: { en: "Mathematician." }, category: "science" });
  });

  describe("quotes", () => {
    it("creates a quote with an opaque id, today's date by default, and reads it back with names", async () => {
      const id = await createQuote(schema.pool, quote({ translations: { fr: "Connais-toi toi-même." }, source: { title: { en: "Phaedrus" }, reference: "p. 4" } }));
      assert.match(id, /^q_[a-z0-9]{10}$/);
      const found = await getQuote(schema.pool, id);
      assert.equal(found?.text, "Know thyself.");
      assert.equal(found?.authorName, "Socrates");
      assert.equal(found?.themeName, "Wisdom");
      assert.deepEqual(found?.translations, { fr: "Connais-toi toi-même." });
      assert.deepEqual(found?.source, { title: { en: "Phaedrus" }, reference: "p. 4" });
      assert.match(found?.addedAt ?? "", /^\d{4}-\d{2}-\d{2}$/);
      assert.equal(found?.isDemo, false);
    });

    it("keeps the date it was given", async () => {
      const id = await createQuote(schema.pool, quote({ addedAt: "2020-02-29" }));
      assert.equal((await getQuote(schema.pool, id))?.addedAt, "2020-02-29");
    });

    it("refuses the same quote twice for one author and language, however it is typed", async () => {
      await createQuote(schema.pool, quote());
      await assert.rejects(createQuote(schema.pool, quote({ text: "  KNOW   thyself. " })), (error: unknown) => error instanceof CatalogueError && /existe déjà/.test(error.message));
      await createQuote(schema.pool, quote({ language: "fr" }));
      await createQuote(schema.pool, quote({ author: "ada-lovelace" }));
    });

    it("refuses an author or a theme that does not exist", async () => {
      await assert.rejects(createQuote(schema.pool, quote({ author: "nobody" })), /Cet auteur n'existe pas/);
      await assert.rejects(createQuote(schema.pool, quote({ theme: "nothing" })), /Ce thème n'existe pas/);
    });

    it("updates a quote, recomputes its identity, and refuses a change that makes it a duplicate", async () => {
      const first = await createQuote(schema.pool, quote());
      const second = await createQuote(schema.pool, quote({ text: "Another one." }));
      await updateQuote(schema.pool, first, quote({ text: "Know thyself, truly.", theme: "courage", status: "published" }));
      const changed = await getQuote(schema.pool, first);
      assert.deepEqual([changed?.text, changed?.themeSlug, changed?.status], ["Know thyself, truly.", "courage", "published"]);
      await assert.rejects(updateQuote(schema.pool, second, quote({ text: "Know thyself, truly." })), /existe déjà/);
      // Saving a quote with its own text again is not a duplicate of itself.
      await updateQuote(schema.pool, first, quote({ text: "Know thyself, truly." }));
    });

    it("keeps the date when an edit leaves it empty", async () => {
      const id = await createQuote(schema.pool, quote({ addedAt: "2021-05-06" }));
      await updateQuote(schema.pool, id, quote({ addedAt: null }));
      assert.equal((await getQuote(schema.pool, id))?.addedAt, "2021-05-06");
    });

    it("says so when the quote to update has been deleted meanwhile", async () => {
      await assert.rejects(updateQuote(schema.pool, "q_0000000000", quote()), /n'existe plus/);
    });

    it("lists newest first, filters by status, theme, author and text in any language, and paginates", async () => {
      for (let index = 0; index < 7; index++) {
        await createQuote(schema.pool, quote({ text: `Quote number ${index}`, status: index % 2 ? "published" : "draft", theme: index < 3 ? "wisdom" : "courage", author: index < 5 ? "socrates" : "ada-lovelace", translations: index === 6 ? { fr: "Une phrase rare" } : {} }));
      }
      const all = await listQuotes(schema.pool, { page: 1, pageSize: 3 });
      assert.equal(all.total, 7);
      assert.deepEqual(all.items.map((item) => item.text), ["Quote number 6", "Quote number 5", "Quote number 4"]);
      assert.deepEqual((await listQuotes(schema.pool, { page: 3, pageSize: 3 })).items.map((item) => item.text), ["Quote number 0"]);

      assert.equal((await listQuotes(schema.pool, { status: "published", page: 1, pageSize: 50 })).total, 3);
      assert.equal((await listQuotes(schema.pool, { theme: "wisdom", page: 1, pageSize: 50 })).total, 3);
      assert.equal((await listQuotes(schema.pool, { author: "ada-lovelace", page: 1, pageSize: 50 })).total, 2);
      assert.equal((await listQuotes(schema.pool, { q: "number 4", page: 1, pageSize: 50 })).total, 1);
      assert.equal((await listQuotes(schema.pool, { q: "PHRASE rare", page: 1, pageSize: 50 })).total, 1);
      assert.equal((await listQuotes(schema.pool, { status: "published", author: "socrates", theme: "wisdom", page: 1, pageSize: 50 })).total, 1);
    });

    it("searches for % and _ as ordinary characters", async () => {
      await createQuote(schema.pool, quote({ text: "100% sure" }));
      await createQuote(schema.pool, quote({ text: "plain text" }));
      assert.equal((await listQuotes(schema.pool, { q: "100%", page: 1, pageSize: 50 })).total, 1);
      assert.equal((await listQuotes(schema.pool, { q: "%", page: 1, pageSize: 50 })).total, 1);
      assert.equal((await listQuotes(schema.pool, { q: "_", page: 1, pageSize: 50 })).total, 0);
      assert.equal(likePattern("a_b%c\\d"), "%a\\_b\\%c\\\\d%");
    });

    it("changes the status of several quotes at once and counts only the ones that changed", async () => {
      const ids = [await createQuote(schema.pool, quote({ text: "A" })), await createQuote(schema.pool, quote({ text: "B" })), await createQuote(schema.pool, quote({ text: "C", status: "published" }))];
      assert.equal(await setQuoteStatus(schema.pool, ids, "published"), 2);
      assert.equal(await setQuoteStatus(schema.pool, ids, "published"), 0);
      assert.equal(await setQuoteStatus(schema.pool, [], "archived"), 0);
      assert.equal((await listQuotes(schema.pool, { status: "published", page: 1, pageSize: 10 })).total, 3);
    });

    it("deletes the quotes asked for, and only those", async () => {
      const keep = await createQuote(schema.pool, quote({ text: "Keep" }));
      const drop = await createQuote(schema.pool, quote({ text: "Drop" }));
      assert.equal(await deleteQuotes(schema.pool, [drop, "q_0000000000"]), 1);
      assert.ok(await getQuote(schema.pool, keep));
      assert.equal(await getQuote(schema.pool, drop), null);
      assert.equal(await deleteQuotes(schema.pool, []), 0);
    });
  });

  describe("authors", () => {
    it("lists with the number of quotes, filters, and searches names in any language", async () => {
      await createQuote(schema.pool, quote());
      const everyone = await listAuthors(schema.pool, { page: 1, pageSize: 10 });
      assert.deepEqual(everyone.items.map((item) => [item.slug, item.quoteCount]), [["ada-lovelace", 0], ["socrates", 1]]);
      assert.equal((await listAuthors(schema.pool, { category: "science", page: 1, pageSize: 10 })).total, 1);
      assert.equal((await listAuthors(schema.pool, { q: "socrate", page: 1, pageSize: 10 })).total, 1);
      assert.equal((await listAuthors(schema.pool, { q: "LOVELACE", page: 1, pageSize: 10 })).total, 1);
    });

    it("refuses a slug that is taken, and a homonym unless it is confirmed", async () => {
      const base = { name: { en: "Ada Lovelace" }, years: { en: "1815" }, description: { en: "x" }, category: "science" as const };
      await assert.rejects(createAuthor(schema.pool, { slug: "ada-lovelace", ...base }), /existe déjà|déjà pris/);
      await assert.rejects(createAuthor(schema.pool, { slug: "ada-2", ...base }), /existe déjà \(slug : ada-lovelace\)/);
      await createAuthor(schema.pool, { slug: "ada-2", ...base, allowHomonym: true });
      assert.ok(await getAuthor(schema.pool, "ada-2"));
    });

    it("updates everything but the slug", async () => {
      await updateAuthor(schema.pool, { slug: "socrates", name: { en: "Socrates of Athens" }, years: { en: "c. 470 to 399 BC" }, description: { en: "Greek philosopher." }, category: "history" });
      const found = await getAuthor(schema.pool, "socrates");
      assert.deepEqual([found?.name.en, found?.category], ["Socrates of Athens", "history"]);
      await assert.rejects(updateAuthor(schema.pool, { slug: "ghost", name: { en: "Ghost" }, years: { en: "1" }, description: { en: "x" }, category: "history" }), /n'existe plus/);
    });

    it("does not delete an author who has quotes, but deletes one who has none", async () => {
      await createQuote(schema.pool, quote());
      await assert.rejects(deleteAuthor(schema.pool, "socrates"), /a des citations/);
      await deleteAuthor(schema.pool, "ada-lovelace");
      assert.equal(await getAuthor(schema.pool, "ada-lovelace"), null);
      await assert.rejects(deleteAuthor(schema.pool, "ada-lovelace"), /n'existe plus/);
    });
  });

  describe("themes", () => {
    it("creates, lists, updates and deletes a theme, and protects one that is in use", async () => {
      await createTheme(schema.pool, { slug: "patience", name: { en: "Patience" }, description: { en: "Waiting well." }, category: "general" });
      assert.equal((await listThemes(schema.pool, { page: 1, pageSize: 10 })).total, 3);
      assert.equal((await listThemes(schema.pool, { category: "emotions", page: 1, pageSize: 10 })).items[0].slug, "courage");
      await updateTheme(schema.pool, { slug: "patience", name: { en: "Patience" }, description: { en: "Waiting calmly." }, category: "emotions" });
      assert.equal((await getTheme(schema.pool, "patience"))?.description.en, "Waiting calmly.");
      await createQuote(schema.pool, quote({ theme: "patience" }));
      await assert.rejects(deleteTheme(schema.pool, "patience"), /a des citations/);
      await deleteTheme(schema.pool, "courage");
      assert.equal(await getTheme(schema.pool, "courage"), null);
    });

    it("refuses a slug that is taken and a homonym", async () => {
      await assert.rejects(createTheme(schema.pool, { slug: "wisdom", name: { en: "Other" }, description: { en: "x" }, category: "general" }), /déjà pris/);
      await assert.rejects(createTheme(schema.pool, { slug: "wisdom-2", name: { en: "wisdom" }, description: { en: "x" }, category: "general" }), /existe déjà \(slug : wisdom\)/);
    });
  });

  describe("pickers and dashboard", () => {
    it("finds authors by slug or by a name in any language, those starting with the text first", async () => {
      await createAuthor(schema.pool, { slug: "plato", name: { en: "Plato", fr: "Platon" }, years: { en: "428 to 348 BC" }, description: { en: "x" }, category: "philosophy" });
      await createAuthor(schema.pool, { slug: "pseudo-socrates", name: { en: "Pseudo Socrates" }, years: { en: "?" }, description: { en: "x" }, category: "philosophy" });
      assert.deepEqual((await lookup(schema.pool, "authors", "soc")).map((item) => item.slug), ["socrates", "pseudo-socrates"]);
      assert.deepEqual((await lookup(schema.pool, "authors", "platon")).map((item) => item.slug), ["plato"]);
      assert.deepEqual((await lookup(schema.pool, "authors", "")).length, 0);
      assert.deepEqual((await lookup(schema.pool, "authors", "100%")).length, 0);
      assert.equal((await lookup(schema.pool, "themes", "cour"))[0].slug, "courage");
      assert.equal((await lookup(schema.pool, "authors", "o", 2)).length, 2);
    });

    it("counts quotes by status, authors and themes, and lists the latest actions", async () => {
      await createQuote(schema.pool, quote({ text: "A" }));
      await createQuote(schema.pool, quote({ text: "B", status: "published" }));
      await recordAudit(schema.pool, { adminEmail: "boss@example.com", action: "quote_created", target: "q_1" });
      const stats = await dashboardStats(schema.pool);
      assert.deepEqual(stats.quotes, { draft: 1, published: 1, archived: 0 });
      assert.deepEqual([stats.authors, stats.themes], [2, 2]);
      assert.equal(stats.recent[0].action, "quote_created");
    });
  });
});
