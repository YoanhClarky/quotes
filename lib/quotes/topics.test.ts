import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_QUOTES } from "./data.ts";
import { en } from "../i18n/messages/en.ts";
import type { QuoteRepository } from "./repository.ts";
import { filterTopics, TOPIC_PAGE_SIZE, holdsRealQuotes, loadTopic, loadTopics } from "./topics.ts";
import { QUOTE_THEMES, type Quote, type QuoteTheme } from "./types.ts";

/** A repository holding exactly the quotes it is given, through the same two methods as the real one. */
function repositoryOf(quotes: readonly Quote[]): QuoteRepository & { asked: Array<{ theme?: QuoteTheme; limit: number; page: number }> } {
  const asked: Array<{ theme?: QuoteTheme; limit: number; page: number }> = [];
  return {
    asked,
    async list(query) {
      asked.push(query);
      const matching = quotes.filter((quote) => query.theme === undefined || quote.theme === query.theme);
      return { items: matching.slice(0, query.limit), hasMore: matching.length > query.limit };
    },
    async findById(id) {
      return quotes.find((quote) => quote.id === id) ?? null;
    },
    async publishedQuotes() {
      return quotes.filter((quote) => quote.status === "published");
    },
    async registeredAuthors() {
      return [];
    },
    async authorCatalogue() {
      return { items: [], hasMore: false };
    },
    async catalogueStats() {
      return { authors: 0, quotes: 0, realQuotes: 0, categories: {} };
    },
    async authors() {
      return [];
    },
    async realAuthors() {
      return [];
    },
    async findAuthor() {
      return null;
    },
    async registeredThemes() {
      return QUOTE_THEMES.map((slug) => ({
        slug,
        name: { en: slug },
        description: { en: `About ${slug}` },
        category: "philosophy-and-ethics",
      }));
    },
    async themeCatalogue() {
      return QUOTE_THEMES.map((slug) => {
        const matching = quotes.filter((quote) => quote.theme === slug);
        return {
          slug,
          name: { en: slug },
          description: { en: `About ${slug}` },
          category: "philosophy-and-ethics",
          quoteCount: matching.length,
          hasRealQuotes: matching.some((quote) => !quote.isDemo),
          hasDemoQuotes: matching.some((quote) => quote.isDemo),
        };
      });
    },
    async findTheme(slug) {
      return QUOTE_THEMES.includes(slug as (typeof QUOTE_THEMES)[number])
        ? { slug, name: { en: slug }, description: { en: `About ${slug}` }, category: "philosophy-and-ethics" }
        : null;
    },
    async catalogueIndex() {
      return { quotes: [], authors: [], themes: [] };
    },
  };
}

const withTheme = (theme: QuoteTheme, patch: Partial<Quote> = {}): Quote => ({ ...DEMO_QUOTES[0], theme, ...patch });

describe("topics", () => {
  it("loads the quotes of one topic, with a bounded page", async () => {
    const repository = repositoryOf([withTheme("mind"), withTheme("ethics")]);
    const topic = await loadTopic("mind", repository);
    assert.ok(topic);
    assert.equal(topic.theme, "mind");
    assert.equal(topic.quotes.length, 1);
    assert.deepEqual(repository.asked, [{ theme: "mind", limit: TOPIC_PAGE_SIZE, page: 1 }]);
    assert.ok(TOPIC_PAGE_SIZE > 0 && TOPIC_PAGE_SIZE <= 100, "a topic page never asks for an unbounded list");
  });

  it("lists every registered topic, including topics without quotes, in the order of the themes", async () => {
    const onlyEthics = await loadTopics(repositoryOf([withTheme("ethics")]));
    assert.deepEqual(onlyEthics.map((topic) => topic.slug), QUOTE_THEMES);
    assert.equal(onlyEthics.find((topic) => topic.slug === "mind")?.quoteCount, 0);
    assert.equal(onlyEthics.find((topic) => topic.slug === "ethics")?.quoteCount, 1);

    const both = await loadTopics(repositoryOf([withTheme("ethics"), withTheme("mind")]));
    assert.deepEqual(both.map((topic) => topic.slug), QUOTE_THEMES);

    const empty = await loadTopics(repositoryOf([]));
    assert.deepEqual(empty.map((topic) => topic.slug), QUOTE_THEMES);
    assert.ok(empty.every((topic) => topic.quoteCount === 0));
  });

  it("knows each demo quote is in a topic, so the demo site has topics to show", async () => {
    const topics = await loadTopics(repositoryOf(DEMO_QUOTES));
    assert.ok(topics.length >= 1);
    for (const quote of DEMO_QUOTES.filter((candidate) => candidate.status === "published")) {
      assert.ok(topics.some((topic) => topic.slug === quote.theme && topic.quoteCount > 0), quote.id);
    }
  });

  it("filters themes by category and accent-insensitive localized text", () => {
    const topics = [
      {
        slug: "sabiduria",
        name: { en: "Wisdom", es: "Sabiduría" },
        description: { en: "Learning from experience." },
        category: "philosophy-and-ethics",
        quoteCount: 0,
        hasRealQuotes: false,
        hasDemoQuotes: false,
      },
      {
        slug: "friendship",
        name: { en: "Friendship", es: "Amistad" },
        description: { en: "Trust between people." },
        category: "relationships",
        quoteCount: 0,
        hasRealQuotes: false,
        hasDemoQuotes: false,
      },
    ] as const;

    assert.deepEqual(filterTopics([...topics], "sabiduria", undefined, "es", en.topics.categories).map((topic) => topic.slug), ["sabiduria"]);
    assert.deepEqual(
      filterTopics([...topics], "", "relationships", "es", en.topics.categories).map((topic) => topic.slug),
      ["friendship"],
    );
    assert.deepEqual(filterTopics([...topics], "no existe", undefined, "es", en.topics.categories), []);
  });

  it("only counts a page as worth indexing when one of its quotes is real", () => {
    assert.equal(holdsRealQuotes([]), false);
    assert.equal(holdsRealQuotes(DEMO_QUOTES), false, "the demo quotes alone are sample content");
    assert.equal(holdsRealQuotes([withTheme("mind", { isDemo: true }), withTheme("mind", { isDemo: false })]), true);
  });
});
