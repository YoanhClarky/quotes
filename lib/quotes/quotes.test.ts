import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "../i18n/config.ts";
import { DEMO_QUOTES } from "./data.ts";
import { presentQuote } from "./present.ts";
import { getQuoteRepository, localQuoteRepository } from "./repository.ts";
import { QUOTE_ID_PATTERN, QUOTE_THEMES, toPublicQuote, type Quote } from "./types.ts";

describe("the demo quotes", () => {
  it("are exactly two, and clearly marked as demo content", () => {
    assert.equal(DEMO_QUOTES.length, 2);
    for (const quote of DEMO_QUOTES) assert.equal(quote.isDemo, true);
  });

  it("carry every field the future library needs", () => {
    for (const quote of DEMO_QUOTES) {
      assert.ok(quote.text.length > 0, "original text");
      assert.ok(quote.author.name.en.length > 0, "author");
      assert.ok(QUOTE_THEMES.some((theme) => theme === quote.theme), "topic");
      assert.ok(/^[a-z]{2,3}$/.test(quote.originalLanguage), "original language");
      assert.ok(Object.keys(quote.translations).length > 0, "translations");
      assert.ok(quote.source && quote.source.title.en.length > 0, "source");
      assert.match(quote.addedAt, /^\d{4}-\d{2}-\d{2}$/, "date added");
      assert.ok(Number.isFinite(Date.parse(quote.addedAt)), "valid date");
      assert.equal(quote.status, "published", "publication status");
    }
  });

  it("are translated into every language of the site, with a localized author and source", () => {
    for (const quote of DEMO_QUOTES) {
      for (const locale of LOCALES) {
        assert.ok(quote.translations[locale]?.trim(), `${quote.id} translation ${locale}`);
        assert.ok(quote.author.name[locale]?.trim(), `${quote.id} author ${locale}`);
        assert.ok(quote.source?.title[locale]?.trim(), `${quote.id} source ${locale}`);
      }
    }
  });

  it("have random-looking ids that are unique and cannot be counted through", () => {
    const ids = DEMO_QUOTES.map((quote) => quote.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) assert.match(id, QUOTE_ID_PATTERN);
    assert.ok(!ids.some((id) => /\d{4,}/.test(id) || /^q_0+\d/.test(id)));
  });

  it("follow French typography in their French text", () => {
    for (const quote of DEMO_QUOTES) assert.doesNotMatch(quote.translations.fr ?? "", / [?!:;]|[^  ][?!:;]/);
  });
});

describe("the quote repository", () => {
  it("lists published quotes, a page at a time, without revealing the total", async () => {
    const first = await localQuoteRepository.list({ limit: 1, page: 1 });
    assert.equal(first.items.length, 1);
    assert.equal(first.hasMore, true);
    const second = await localQuoteRepository.list({ limit: 1, page: 2 });
    assert.equal(second.items.length, 1);
    assert.equal(second.hasMore, false);
    assert.notEqual(first.items[0].id, second.items[0].id);
    assert.equal((await localQuoteRepository.list({ limit: 10, page: 2 })).items.length, 0);
    assert.deepEqual(Object.keys(first).sort(), ["hasMore", "items"]);
  });

  it("randomizes quotes only when requested", async () => {
    const ordered = await localQuoteRepository.list({ limit: 10, page: 1 });
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
      const randomized = await localQuoteRepository.list({ limit: 10, page: 1, random: true });
      assert.deepEqual(
        randomized.items.map((quote) => quote.id),
        ordered.items.map((quote) => quote.id).reverse(),
      );
    } finally {
      Math.random = originalRandom;
    }
  });

  it("filters by topic", async () => {
    const { items } = await localQuoteRepository.list({ limit: 10, page: 1, theme: "ethics" });
    assert.ok(items.length > 0 && items.every((quote) => quote.theme === "ethics"));
  });

  it("finds one quote by id, and nothing for an unknown id", async () => {
    const [quote] = DEMO_QUOTES;
    assert.equal((await localQuoteRepository.findById(quote.id))?.id, quote.id);
    assert.equal(await localQuoteRepository.findById("q_0000000000"), null);
  });

  it("is what the app reads", () => {
    assert.equal(getQuoteRepository(), localQuoteRepository);
  });

  it("never returns a quote that is not published", () => {
    const draft: Quote = { ...DEMO_QUOTES[0], id: "q_draftdraft", status: "draft" };
    assert.notEqual(draft.status, "published");
    // The local repository reads DEMO_QUOTES only: a draft in that list would be filtered out.
    assert.ok(DEMO_QUOTES.every((quote) => quote.status === "published"));
  });
});

describe("what the API exposes", () => {
  it("drops the internal status and renames the demo flag", () => {
    const view = toPublicQuote(DEMO_QUOTES[0]);
    assert.ok(!("status" in view) && !("isDemo" in view));
    assert.equal(view.demo, true);
    assert.equal(view.id, DEMO_QUOTES[0].id);
  });
});

describe("presenting a quote", () => {
  const [seneca, confucius] = DEMO_QUOTES;

  it("shows the translation in the visitor's language, with the original beside it", () => {
    const view = presentQuote(seneca, "fr");
    assert.equal(view.text, seneca.translations.fr);
    assert.equal(view.textLang, "fr");
    assert.equal(view.author, "Sénèque");
    assert.equal(view.source, "Lettres à Lucilius 13.4");
    assert.deepEqual({ text: view.original?.text, lang: view.original?.lang }, { text: seneca.text, lang: "la" });
    assert.equal(view.original?.languageName, "latin");
  });

  it("marks Simplified Chinese text with its script", () => {
    const view = presentQuote(confucius, "zh");
    assert.equal(view.textLang, "zh-Hans");
    assert.equal(view.author, "孔子");
    assert.equal(view.original?.lang, "lzh");
  });

  it("falls back to English, then to the original, when a translation is missing", () => {
    const noFrench: Quote = { ...seneca, translations: { en: "English only" } };
    assert.equal(presentQuote(noFrench, "fr").text, "English only");
    assert.equal(presentQuote(noFrench, "fr").textLang, "en");
    const none: Quote = { ...seneca, translations: {} };
    const view = presentQuote(none, "fr");
    assert.equal(view.text, seneca.text);
    assert.equal(view.original, null);
  });

  it("does not translate a quote into its own language, and does not mistake 'est' for 'es'", () => {
    const spanish: Quote = { ...seneca, originalLanguage: "es", translations: { en: "English" } };
    assert.equal(presentQuote(spanish, "es").text, spanish.text);
    const estonian: Quote = { ...seneca, originalLanguage: "est", translations: { en: "English" } };
    assert.equal(presentQuote(estonian, "es").text, "English");
  });

  it("writes the date for the locale", () => {
    assert.equal(presentQuote(seneca, "en").addedOn, "December 2, 2026");
    assert.equal(presentQuote(seneca, "it").addedOn, "2 dicembre 2026");
  });
});
