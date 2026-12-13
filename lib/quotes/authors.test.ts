import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "../i18n/config.ts";
import { AUTHOR_PAGE_SIZE, isValidAuthorSlug, loadAuthor, loadAuthorCatalogue, loadAuthors } from "./authors.ts";
import { DEMO_AUTHORS, DEMO_QUOTES } from "./data.ts";
import type { QuoteRepository } from "./repository.ts";
import { AUTHOR_SLUG_PATTERN, toPublicQuote, type Author, type Quote } from "./types.ts";

/** A repository holding exactly the quotes it is given, through the same methods as the real one. */
function repositoryOf(quotes: Quote[], registered: Author[] = DEMO_AUTHORS.slice()): QuoteRepository & { asked: Array<{ author?: string; limit: number }> } {
  const asked: Array<{ author?: string; limit: number }> = [];
  return {
    asked,
    async list(query) {
      asked.push({ author: query.author, limit: query.limit });
      const matching = quotes.filter((quote) => query.author === undefined || quote.author.slug === query.author);
      return { items: matching.slice(0, query.limit), hasMore: matching.length > query.limit };
    },
    async findById(id) {
      return quotes.find((quote) => quote.id === id) ?? null;
    },
    async publishedQuotes() {
      return quotes.filter((quote) => quote.status === "published");
    },
    async registeredAuthors() {
      return registered;
    },
    async authorCatalogue({ category, limit }) {
      const items = registered.filter((author) => author.category === category).slice(0, limit).map((author) => ({
        author,
        quoteCount: quotes.filter((quote) => quote.author.slug === author.slug && quote.status === "published").length,
      }));
      return { items, hasMore: false };
    },
    async catalogueStats() {
      return { authors: registered.length, quotes: quotes.length, realQuotes: quotes.filter((quote) => !quote.isDemo).length, categories: {} };
    },
    async authors() {
      return registered.filter((author) => quotes.some((quote) => quote.author.slug === author.slug));
    },
    async realAuthors() {
      return registered.filter((author) => quotes.some((quote) => quote.author.slug === author.slug && !quote.isDemo));
    },
    async findAuthor(slug) {
      return registered.find((author) => author.slug === slug) ?? null;
    },
    async registeredThemes() {
      return [];
    },
    async themeCatalogue() {
      return [];
    },
    async findTheme() {
      return null;
    },
    async catalogueIndex() {
      return { quotes: [], authors: [], themes: [] };
    },
  };
}

const [seneca, confucius] = DEMO_AUTHORS;
const by = (author: Author, patch: Partial<Quote> = {}): Quote => ({ ...DEMO_QUOTES[0], author, ...patch });

describe("the authors of the demo quotes", () => {
  it("have readable, unique slugs that are safe in an address", () => {
    const slugs = DEMO_AUTHORS.map((author) => author.slug);
    assert.equal(new Set(slugs).size, slugs.length);
    for (const slug of slugs) assert.match(slug, AUTHOR_SLUG_PATTERN, slug);
    for (const bad of ["", "Seneca", "sen eca", "sen/eca", "-seneca", "seneca-", "sen--eca", "sénèque", "a".repeat(61), "../x"]) {
      assert.doesNotMatch(bad, AUTHOR_SLUG_PATTERN, bad);
    }
  });

  it("are named, dated and described in every language of the site", () => {
    for (const author of DEMO_AUTHORS) {
      assert.ok(author.name.en.trim(), `${author.slug} English name`);
      assert.ok(author.years.en.trim(), `${author.slug} English years`);
      assert.ok(author.description.en.trim(), `${author.slug} English description`);
      for (const locale of LOCALES) {
        assert.ok((author.name[locale] ?? author.name.en).trim(), `${author.slug} name ${locale}`);
        assert.ok((author.years[locale] ?? author.years.en).trim(), `${author.slug} years ${locale}`);
        assert.ok((author.description[locale] ?? author.description.en).trim(), `${author.slug} description ${locale}`);
        assert.doesNotMatch(author.description[locale] ?? author.description.en, /[—―]/, `${author.slug} ${locale}: no long dash`);
        assert.doesNotMatch(author.years[locale] ?? author.years.en, /[—―]/, `${author.slug} ${locale}: no long dash`);
      }
    }
  });

  it("provides around one hundred authors in broad categories", () => {
    assert.ok(DEMO_AUTHORS.length >= 100);
    assert.ok(DEMO_AUTHORS.every((author) => author.category));
  });

  it("are the very authors of the demo quotes, not copies", () => {
    for (const quote of DEMO_QUOTES) assert.ok(DEMO_AUTHORS.includes(quote.author), quote.id);
  });

  it("show only their slug and name in what the API returns", () => {
    const view = toPublicQuote(DEMO_QUOTES[0]);
    assert.deepEqual(Object.keys(view.author).sort(), ["name", "slug"]);
    assert.equal(view.author.slug, "seneca");
  });
});

describe("author address slugs", () => {
  it("accepts valid slugs without requiring a compile-time author registry", () => {
    for (const author of DEMO_AUTHORS) assert.ok(isValidAuthorSlug(author.slug), author.slug);
    assert.ok(isValidAuthorSlug("new-database-author"));
    for (const bad of ["", "Seneca", "SENECA", "seneca ", " seneca", "seneca/", "seneca/x", "%73eneca", "../seneca", "a".repeat(61)]) {
      assert.ok(!isValidAuthorSlug(bad), JSON.stringify(bad));
    }
  });
});

describe("loading authors", () => {
  it("loads one author with their quotes, through a bounded page", async () => {
    const repository = repositoryOf([by(seneca), by(confucius)]);
    const page = await loadAuthor("seneca", repository);
    assert.equal(page?.author.slug, "seneca");
    assert.equal(page?.quotes.length, 1);
    assert.deepEqual(repository.asked, [{ author: "seneca", limit: AUTHOR_PAGE_SIZE }]);
    assert.ok(AUTHOR_PAGE_SIZE > 0 && AUTHOR_PAGE_SIZE <= 100);
  });

  it("returns null for an author that does not exist", async () => {
    assert.equal(await loadAuthor("nobody", repositoryOf([by(seneca)])), null);
  });

  it("keeps an author with no published quote, as an empty page, for their own address", async () => {
    const page = await loadAuthor("confucius", repositoryOf([by(seneca)]));
    assert.equal(page?.author.slug, "confucius");
    assert.deepEqual(page?.quotes, []);
  });

  it("lists only the authors who have a published quote", async () => {
    const onlySeneca = await loadAuthors(repositoryOf([by(seneca)]));
    assert.deepEqual(onlySeneca.map((page) => page.author.slug), ["seneca"]);
    assert.deepEqual(await loadAuthors(repositoryOf([])), []);
    const both = await loadAuthors(repositoryOf([by(seneca), by(confucius)]));
    assert.deepEqual(both.map((page) => page.author.slug).sort(), ["confucius", "seneca"]);
  });

  it("loads the complete author catalogue, including authors awaiting their first quote", async () => {
    const pages = await loadAuthorCatalogue(repositoryOf([by(seneca)]));
    assert.equal(pages.length, DEMO_AUTHORS.length);
  });

  it("finds every demo quote under its author in the real repository", async () => {
    const pages = await loadAuthors();
    for (const quote of DEMO_QUOTES) {
      const page = pages.find((candidate) => candidate.author.slug === quote.author.slug);
      assert.ok(page?.quotes.some((inPage) => inPage.id === quote.id), quote.id);
    }
  });
});
