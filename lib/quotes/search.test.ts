import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CORPUS_TTL_MS, fold, GROUP_LIMIT, loadSearchCorpus, MAX_QUERY_LENGTH, MAX_TERMS, parseSearchQuery, searchCorpus, type SearchCorpus } from "./search.ts";
import type { Locale } from "../i18n/config.ts";
import { localQuoteRepository, type QuoteRepository } from "./repository.ts";
import type { Author, Quote, Theme } from "./types.ts";

const seneca: Author = {
  slug: "seneca",
  name: { en: "Seneca", fr: "Sénèque" },
  years: { en: "4 BC to 65 AD" },
  description: { en: "Roman Stoic philosopher" },
  category: "philosophy",
};
const hugo: Author = {
  slug: "victor-hugo",
  name: { en: "Victor Hugo" },
  years: { en: "1802 to 1885" },
  description: { en: "French writer" },
  category: "literature",
};
const sherlock: Author = {
  slug: "sherlock-holmes",
  name: { en: "Sherlock Holmes" },
  years: { en: "Fictional" },
  description: { en: "Detective" },
  category: "fiction",
};

function quote(id: string, author: Author, theme: string, text: string, extra: Partial<Quote> = {}): Quote {
  return {
    id: `q_${id.padEnd(10, "0")}`,
    text,
    originalLanguage: "en",
    author,
    theme,
    translations: {},
    source: null,
    addedAt: "2026-12-01",
    status: "published",
    isDemo: false,
    ...extra,
  };
}

const themes: Theme[] = [
  { slug: "anger", name: { en: "Anger", fr: "Colère" }, description: { en: "Fury and how to hold it" }, category: "emotions" },
  { slug: "love", name: { en: "Love", fr: "Amour" }, description: { en: "Care for another person" }, category: "relationships" },
  { slug: "empty", name: { en: "Silence" }, description: { en: "Nothing said" }, category: "general" },
];

const corpus: SearchCorpus = {
  themes,
  quotes: [
    quote("a1", seneca, "anger", "The greatest remedy for anger is delay.", { addedAt: "2026-12-03" }),
    quote("a2", seneca, "love", "We suffer more often in imagination than in reality.", { addedAt: "2026-12-02" }),
    quote("a3", hugo, "love", "To love another person is to see the face of God.", { translations: { fr: "Aimer une autre personne, c'est voir le visage de Dieu." } }),
    quote("a4", sherlock, "anger", "You see, but you do not observe, and anger blinds.", { source: { title: { en: "A Scandal in Bohemia" } } }),
    quote("a5", hugo, "love", "Draft quote about love.", { status: "draft" }),
    quote("a6", hugo, "love", "Les misérables n'ont pas de repos, œuvres d'amour.", { originalLanguage: "fr" }),
  ],
};

const page: { locale: Locale; page: number; pageSize: number } = { locale: "en", page: 1, pageSize: 50 };
const ask = (text: string, options = page) => {
  const query = parseSearchQuery(text);
  assert.ok(query, `"${text}" is a search`);
  return searchCorpus(corpus, query, options);
};
const ids = (results: ReturnType<typeof ask>) => results.quotes.items.map((item) => item.id.slice(2, 4));

describe("fold", () => {
  it("ignores case, accents, ligatures and curly apostrophes", () => {
    assert.equal(fold("Sénèque"), "seneque");
    assert.equal(fold("ŒUVRES"), "oeuvres");
    assert.equal(fold("Straße"), "strasse");
    assert.equal(fold("l’amour"), "l'amour");
    assert.equal(fold("İstanbul"), "istanbul");
    assert.equal(fold("  many   spaces  "), "many spaces");
  });

  it("unifies the Arabic forms of alef and drops the vowel marks", () => {
    assert.equal(fold("أحمد"), fold("احمد"));
    assert.equal(fold("كَلِمَة"), fold("كلمة"));
  });

  it("leaves Chinese as it is", () => {
    assert.equal(fold("知行合一"), "知行合一");
  });
});

describe("parseSearchQuery", () => {
  it("returns the cleaned text and the folded words", () => {
    assert.deepEqual(parseSearchQuery("  Sénèque   COLÈRE "), { text: "Sénèque COLÈRE", terms: ["seneque", "colere"] });
  });

  it("is nothing for no search, spaces, or words too short to mean something", () => {
    assert.equal(parseSearchQuery(undefined), null);
    assert.equal(parseSearchQuery(""), null);
    assert.equal(parseSearchQuery("   "), null);
    assert.equal(parseSearchQuery("a"), null);
    assert.equal(parseSearchQuery("? !"), null);
  });

  it("drops the short words but keeps the others", () => {
    assert.deepEqual(parseSearchQuery("a love")?.terms, ["love"]);
  });

  it("accepts one Chinese, Japanese or Korean character", () => {
    assert.deepEqual(parseSearchQuery("爱")?.terms, ["爱"]);
  });

  it("takes the first of a repeated parameter and ignores a value that is not text", () => {
    assert.equal(parseSearchQuery(["love", "anger"])?.text, "love");
    assert.equal(parseSearchQuery([]), null);
  });

  it("cuts a long search and keeps at most MAX_TERMS different words", () => {
    assert.equal(parseSearchQuery("x".repeat(500))?.text.length, MAX_QUERY_LENGTH);
    const many = parseSearchQuery("one two three four five six seven eight nine one");
    assert.equal(many?.terms.length, MAX_TERMS);
    assert.deepEqual(many?.terms, ["one", "two", "three", "four", "five", "six"]);
  });
});

describe("searchCorpus", () => {
  it("finds a word in the text of a quote", () => {
    const results = ask("remedy");
    assert.deepEqual(ids(results), ["a1"]);
    assert.equal(results.quotes.total, 1);
    assert.equal(results.quotes.hasMore, false);
  });

  it("ignores accents and case in what is typed and in what is read", () => {
    assert.deepEqual(ids(ask("MISERABLES")), ["a6"]);
    assert.deepEqual(ids(ask("oeuvres")), ["a6"]);
    assert.deepEqual(ids(ask("seneque", { ...page, locale: "fr" })), ["a1", "a2"]);
  });

  it("needs every word, wherever each one is: the author, the topic, the text, the source", () => {
    assert.deepEqual(ids(ask("seneca anger")), ["a1"]);
    assert.deepEqual(ids(ask("scandal bohemia")), ["a4"]);
    assert.deepEqual(ids(ask("seneca bohemia")), []);
  });

  it("finds a quote by the name of its topic in the language of the page", () => {
    assert.deepEqual(ids(ask("colere", { ...page, locale: "fr" })), ["a1", "a4"]);
  });

  it("reads the translation the visitor sees, and the original wording too", () => {
    assert.deepEqual(ids(ask("visage", { ...page, locale: "fr" })), ["a3"]);
    assert.deepEqual(ids(ask("face of god")), ["a3"]);
    assert.deepEqual(ids(ask("face of god", { ...page, locale: "fr" })), ["a3"]);
  });

  it("never returns a quote that is not published", () => {
    assert.deepEqual(ids(ask("draft")), []);
  });

  it("puts whole words before parts of words, and words side by side first", () => {
    // "anger" is a whole word in a1 and a4; "angered" would only be part of a word.
    const results = ask("greatest remedy");
    assert.deepEqual(ids(results), ["a1"]);
    const both = searchCorpus(
      {
        themes,
        quotes: [
          quote("b1", hugo, "love", "Love and then a long time later, anger.", { addedAt: "2026-12-09" }),
          quote("b2", hugo, "love", "Anger, then love.", { addedAt: "2026-12-01" }),
        ],
      },
      parseSearchQuery("anger then")!,
      page,
    );
    assert.deepEqual(both.quotes.items.map((item) => item.id.slice(2, 4)), ["b2", "b1"]);
    const parts = searchCorpus(
      {
        themes,
        quotes: [
          quote("c1", hugo, "love", "He was angered at once.", { addedAt: "2026-12-09" }),
          quote("c2", hugo, "love", "Anger rose.", { addedAt: "2026-12-01" }),
        ],
      },
      parseSearchQuery("anger")!,
      page,
    );
    assert.deepEqual(parts.quotes.items.map((item) => item.id.slice(2, 4)), ["c2", "c1"]);
  });

  it("orders equal matches newest first, the same way every time", () => {
    const first = ids(ask("love"));
    assert.deepEqual(first, ids(ask("love")));
    assert.deepEqual(ids(ask("seneca")), ["a1", "a2"]);
  });

  it("pages the quotes and says whether another page exists", () => {
    const query = parseSearchQuery("seneca")!;
    const one = searchCorpus(corpus, query, { locale: "en", page: 1, pageSize: 1 });
    assert.deepEqual(one.quotes.items.map((item) => item.id.slice(2, 4)), ["a1"]);
    assert.equal(one.quotes.hasMore, true);
    assert.equal(one.quotes.total, 2);
    const two = searchCorpus(corpus, query, { locale: "en", page: 2, pageSize: 1 });
    assert.deepEqual(two.quotes.items.map((item) => item.id.slice(2, 4)), ["a2"]);
    assert.equal(two.quotes.hasMore, false);
    // Authors and topics are for the first page only.
    assert.equal(two.authors.items.length, 0);
    assert.equal(two.themes.items.length, 0);
    assert.equal(searchCorpus(corpus, query, { locale: "en", page: 9, pageSize: 1 }).quotes.items.length, 0);
  });

  it("finds authors by name, in any language, and counts their quotes", () => {
    const results = ask("seneque");
    assert.deepEqual(results.authors.items.map((entry) => [entry.author.slug, entry.quoteCount]), [["seneca", 2]]);
    assert.equal(results.authors.total, 1);
    assert.deepEqual(ask("victor hugo").authors.items.map((entry) => [entry.author.slug, entry.quoteCount]), [["victor-hugo", 2]]);
  });

  it("does not offer an author through the words of a description, nor one who has no published quote", () => {
    assert.equal(ask("philosopher").authors.total, 0);
    const none = searchCorpus({ themes, quotes: [quote("d1", hugo, "love", "Words.", { status: "draft" })] }, parseSearchQuery("hugo")!, page);
    assert.equal(none.authors.total, 0);
  });

  it("finds topics by name or description, and only those that hold a quote", () => {
    assert.deepEqual(ask("colere", { ...page, locale: "fr" }).themes.items.map((entry) => [entry.theme.slug, entry.quoteCount]), [["anger", 2]]);
    assert.deepEqual(ask("fury").themes.items.map((entry) => entry.theme.slug), ["anger"]);
    assert.equal(ask("silence").themes.total, 0);
  });

  it("keeps the authors and topics to GROUP_LIMIT and still counts them all", () => {
    const authors: Author[] = Array.from({ length: GROUP_LIMIT + 4 }, (_, index) => ({ ...hugo, slug: `writer-${index}`, name: { en: `Writer ${index}` } }));
    const many = searchCorpus({ themes, quotes: authors.map((author, index) => quote(`e${index}`, author, "love", "Words.")) }, parseSearchQuery("writer")!, page);
    assert.equal(many.authors.items.length, GROUP_LIMIT);
    assert.equal(many.authors.total, GROUP_LIMIT + 4);
  });

  it("finds Chinese text with no spaces", () => {
    const zh = searchCorpus({ themes, quotes: [quote("f1", hugo, "love", "知行合一", { originalLanguage: "lzh" })] }, parseSearchQuery("行合")!, { ...page, locale: "zh" });
    assert.equal(zh.quotes.total, 1);
  });

  it("is quick on a big library", () => {
    const big: SearchCorpus = { themes, quotes: Array.from({ length: 20_000 }, (_, index) => quote(`g${index}`, hugo, "love", `Quote number ${index} about patience and time.`)) };
    const started = performance.now();
    const results = searchCorpus(big, parseSearchQuery("patience time")!, page);
    assert.equal(results.quotes.total, 20_000);
    assert.ok(performance.now() - started < 2000, "20,000 quotes in under two seconds");
  });
});

describe("loadSearchCorpus", () => {
  function counting(): QuoteRepository & { reads: number } {
    const repository = {
      ...localQuoteRepository,
      reads: 0,
      async publishedQuotes() {
        repository.reads++;
        return corpus.quotes;
      },
      async registeredThemes() {
        return themes;
      },
    };
    return repository;
  }

  it("reads the library once for a burst of searches, then again after CORPUS_TTL_MS", async () => {
    const repository = counting();
    const loaded = await loadSearchCorpus(repository, 1_000);
    assert.equal(loaded.quotes.length, corpus.quotes.length);
    await loadSearchCorpus(repository, 1_000 + CORPUS_TTL_MS - 1);
    assert.equal(repository.reads, 1);
    await loadSearchCorpus(repository, 1_000 + CORPUS_TTL_MS);
    assert.equal(repository.reads, 2);
  });

  it("does not keep a failed read", async () => {
    let attempts = 0;
    const repository: QuoteRepository = {
      ...localQuoteRepository,
      async publishedQuotes() {
        attempts++;
        if (attempts === 1) throw new Error("database down");
        return [];
      },
      async registeredThemes() {
        return [];
      },
    };
    await assert.rejects(loadSearchCorpus(repository, 5_000), /database down/);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual((await loadSearchCorpus(repository, 5_001)).quotes, []);
    assert.equal(attempts, 2);
  });
});
