import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "../i18n/config.ts";
import { AUTHOR_PAGE_SIZE, isKnownAuthorSlug, loadAuthor, loadAuthors } from "./authors.ts";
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
    async authors() {
      return registered.filter((author) => quotes.some((quote) => quote.author.slug === author.slug));
    },
    async findAuthor(slug) {
      return registered.find((author) => author.slug === slug) ?? null;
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
      for (const locale of LOCALES) {
        assert.ok(author.name[locale]?.trim(), `${author.slug} name ${locale}`);
        assert.ok(author.years[locale]?.trim(), `${author.slug} years ${locale}`);
        assert.ok(author.description[locale]?.trim(), `${author.slug} description ${locale}`);
        assert.doesNotMatch(author.description[locale] ?? "", /[—―]/, `${author.slug} ${locale}: no long dash`);
        assert.doesNotMatch(author.years[locale] ?? "", /[—―]/, `${author.slug} ${locale}: no long dash`);
      }
    }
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

describe("which authors the site knows", () => {
  it("knows a registered slug exactly, and nothing near it", () => {
    for (const author of DEMO_AUTHORS) assert.ok(isKnownAuthorSlug(author.slug), author.slug);
    for (const bad of ["", "Seneca", "SENECA", "seneca ", " seneca", "seneca/", "seneca/x", "sen", "%73eneca", "../seneca", "nobody", "constructor", "__proto__"]) {
      assert.ok(!isKnownAuthorSlug(bad), JSON.stringify(bad));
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

  it("finds every demo quote under its author in the real repository", async () => {
    const pages = await loadAuthors();
    for (const quote of DEMO_QUOTES) {
      const page = pages.find((candidate) => candidate.author.slug === quote.author.slug);
      assert.ok(page?.quotes.some((inPage) => inPage.id === quote.id), quote.id);
    }
  });
});
