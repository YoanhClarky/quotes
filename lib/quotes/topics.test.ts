import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_QUOTES } from "./data.ts";
import type { QuoteRepository } from "./repository.ts";
import { TOPIC_PAGE_SIZE, holdsRealQuotes, loadTopic, loadTopics } from "./topics.ts";
import { QUOTE_THEMES, type Quote, type QuoteTheme } from "./types.ts";

/** A repository holding exactly the quotes it is given, through the same two methods as the real one. */
function repositoryOf(quotes: Quote[]): QuoteRepository & { asked: Array<{ theme?: QuoteTheme; limit: number; page: number }> } {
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
    async authors() {
      return [];
    },
    async findAuthor() {
      return null;
    },
  };
}

const withTheme = (theme: QuoteTheme, patch: Partial<Quote> = {}): Quote => ({ ...DEMO_QUOTES[0], theme, ...patch });

describe("topics", () => {
  it("loads the quotes of one topic, with a bounded page", async () => {
    const repository = repositoryOf([withTheme("mind"), withTheme("ethics")]);
    const topic = await loadTopic("mind", repository);
    assert.equal(topic.theme, "mind");
    assert.equal(topic.quotes.length, 1);
    assert.deepEqual(repository.asked, [{ theme: "mind", limit: TOPIC_PAGE_SIZE, page: 1 }]);
    assert.ok(TOPIC_PAGE_SIZE > 0 && TOPIC_PAGE_SIZE <= 100, "a topic page never asks for an unbounded list");
  });

  it("lists only the topics that hold a quote, in the order of the themes", async () => {
    const onlyEthics = await loadTopics(repositoryOf([withTheme("ethics")]));
    assert.deepEqual(onlyEthics.map((topic) => topic.theme), ["ethics"]);

    const both = await loadTopics(repositoryOf([withTheme("ethics"), withTheme("mind")]));
    assert.deepEqual(both.map((topic) => topic.theme), QUOTE_THEMES.filter((theme) => both.some((topic) => topic.theme === theme)));

    assert.deepEqual(await loadTopics(repositoryOf([])), []);
  });

  it("knows each demo quote is in a topic, so the demo site has topics to show", async () => {
    const topics = await loadTopics();
    assert.ok(topics.length >= 1);
    for (const quote of DEMO_QUOTES.filter((candidate) => candidate.status === "published")) {
      assert.ok(topics.some((topic) => topic.quotes.some((inTopic) => inTopic.id === quote.id)), quote.id);
    }
  });

  it("only counts a page as worth indexing when one of its quotes is real", () => {
    assert.equal(holdsRealQuotes([]), false);
    assert.equal(holdsRealQuotes(DEMO_QUOTES), false, "the demo quotes alone are sample content");
    assert.equal(holdsRealQuotes([withTheme("mind", { isDemo: true }), withTheme("mind", { isDemo: false })]), true);
  });
});
