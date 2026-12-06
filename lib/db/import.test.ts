import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseCatalogueImport } from "./import.ts";
import { AUTHOR_CATEGORIES } from "../quotes/types.ts";

const validDocument = {
  version: 1,
  themes: [
    { slug: "mind", name: { en: "Mind", fr: "Esprit" }, description: { en: "Thoughts", fr: "Pensées" } },
  ],
  authors: [
    {
      slug: "ada-lovelace",
      name: { en: "Ada Lovelace" },
      years: { en: "1815 to 1852" },
      description: { en: "English mathematician." },
      category: "science",
    },
  ],
  quotes: [
    {
      text: "A sample original quote.",
      language: "en",
      author: "ada-lovelace",
      theme: "mind",
      translations: { fr: "Une citation originale." },
      source: { title: { en: "Letters" }, reference: "1.1" },
      status: "published",
    },
  ],
};

describe("catalogue import format", () => {
  it("keeps the downloadable example valid", async () => {
    const example: unknown = JSON.parse(await readFile(new URL("../../public/catalogue-import.example.json", import.meta.url), "utf8"));
    assert.equal(parseCatalogueImport(example).quotes.length, 1);
  });

  it("provides more than 500 themes with names and descriptions in every site language", async () => {
    const catalogue: unknown = JSON.parse(await readFile(new URL("../../data/catalogue-themes.v1.json", import.meta.url), "utf8"));
    const themes = parseCatalogueImport(catalogue).themes;
    assert.ok(themes.length > 500);
    assert.equal(new Set(themes.map((theme) => theme.category)).size, 16);
    for (const theme of themes) {
      assert.equal(Object.keys(theme.name).length, 8, `${theme.slug} names`);
      assert.equal(Object.keys(theme.description).length, 8, `${theme.slug} descriptions`);
      assert.ok(theme.category);
      for (const [locale, value] of Object.entries(theme.name)) {
        assert.ok(!value.includes("?"), `${theme.slug} name.${locale} contains a question-mark placeholder`);
      }
      for (const [locale, value] of Object.entries(theme.description)) {
        assert.ok(!value.includes("?"), `${theme.slug} description.${locale} contains a question-mark placeholder`);
      }
    }
  });

  it("provides more than 500 authors across all categories in every site language", async () => {
    const catalogue: unknown = JSON.parse(await readFile(new URL("../../data/catalogue-authors.v1.json", import.meta.url), "utf8"));
    const authors = parseCatalogueImport(catalogue).authors;
    const expectedCategoryCounts: Record<(typeof AUTHOR_CATEGORIES)[number], number> = {
      fiction: 129,
      manga: 117,
      philosophy: 120,
      science: 122,
      literature: 122,
      history: 126,
      art: 120,
      entertainment: 120,
      music: 120,
      leadership: 118,
      sports: 118,
      activism: 122,
      religion: 124,
      psychology: 124,
      technology: 124,
      business: 124,
      education: 122,
      journalism: 122,
      exploration: 122,
      culinary: 122,
      architecture: 122,
      comics: 122,
      mythology: 122,
    };
    assert.equal(authors.length, 2804);
    assert.equal(new Set(authors.map((author) => author.slug)).size, authors.length);
    assert.equal(new Set(authors.map((author) => author.category)).size, AUTHOR_CATEGORIES.length);
    for (const category of AUTHOR_CATEGORIES) {
      assert.equal(authors.filter((author) => author.category === category).length, expectedCategoryCounts[category], `${category} count`);
    }
    for (const category of [
      "activism", "religion", "psychology", "technology", "business", "education",
      "journalism", "exploration", "culinary", "architecture", "comics", "mythology",
    ]) {
      assert.ok(authors.filter((author) => author.category === category).length >= 10, `${category} author count`);
    }
    for (const author of authors) {
      for (const field of [author.name, author.years, author.description]) {
        assert.equal(Object.keys(field).length, 8, `${author.slug} localized fields`);
        for (const [locale, value] of Object.entries(field)) {
          assert.ok(!value.includes("?"), `${author.slug} ${locale} text contains a question-mark placeholder`);
        }
      }
      for (const locale of ["fr", "es", "pt", "de", "it", "ar", "zh"] as const) {
        assert.notEqual(author.description[locale], author.description.en, `${author.slug} ${locale} description falls back to English`);
      }
    }
  });

  it("provides sourced, published quotes and supplemental authors in all eight languages", async () => {
    const catalogue: unknown = JSON.parse(await readFile(new URL("../../data/catalogue-quotes.v1.json", import.meta.url), "utf8"));
    const parsed = parseCatalogueImport(catalogue);
    assert.equal(parsed.authors.length, 4);
    assert.equal(parsed.quotes.length, 29);
    assert.equal(new Set(parsed.quotes.map((quote) => quote.author)).size, 9);
    for (const author of parsed.authors) {
      for (const field of [author.name, author.years, author.description]) assert.equal(Object.keys(field).length, 8, `${author.slug} locales`);
    }
    for (const quote of parsed.quotes) {
      assert.equal(quote.status, "published");
      assert.equal(Object.keys(quote.translations).length, 8, `${quote.author} quote translations`);
      assert.ok(quote.source?.title.en, `${quote.author} source title`);
      assert.ok(quote.source?.reference, `${quote.author} source reference`);
    }
  });

  it("provides 200 sourced, translated, published quotes with valid catalogue references", async () => {
    const [draftInput, quoteInput, authorInput, themeInput] = await Promise.all([
      readFile(new URL("../../data/catalogue-quotes.v2.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-quotes.v1.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-authors.v1.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-themes.v1.json", import.meta.url), "utf8"),
    ]);
    const parsed = parseCatalogueImport(JSON.parse(draftInput));
    const existing = parseCatalogueImport(JSON.parse(quoteInput));
    const authors = parseCatalogueImport(JSON.parse(authorInput)).authors;
    const themes = parseCatalogueImport(JSON.parse(themeInput)).themes;
    const authorSlugs = new Set([...authors, ...parsed.authors].map((author) => author.slug));
    const themeSlugs = new Set(themes.map((theme) => theme.slug));
    const signature = (quote: (typeof parsed.quotes)[number]) =>
      `${quote.author}\u0000${quote.language}\u0000${quote.text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()}`;
    const existingSignatures = new Set(existing.quotes.map(signature));

    const quoteLocales = ["en", "fr", "es", "pt", "de", "it", "ar", "zh"] as const;
    const localizedText: Record<(typeof quoteLocales)[number], string[]> = {
      en: [],
      fr: [],
      es: [],
      pt: [],
      de: [],
      it: [],
      ar: [],
      zh: [],
    };
    const expectedAccents = {
      fr: /[\u00e0\u00e2\u00e7\u00e9\u00e8\u00ea\u00eb\u00ee\u00ef\u00f4\u00f9\u00fb\u00fc\u00ff\u0153\u00e6]/i,
      es: /[\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1]/i,
      pt: /[\u00e1\u00e0\u00e2\u00e3\u00e7\u00e9\u00ea\u00ed\u00f3\u00f5\u00f4\u00fa\u00fc]/i,
      de: /[\u00e4\u00f6\u00fc\u00df]/i,
      it: /[\u00e0\u00e8\u00e9\u00ec\u00ed\u00f2\u00f3\u00f9]/i,
    };

    assert.equal(parsed.quotes.length, 200);
    assert.equal(new Set(parsed.quotes.map(signature)).size, parsed.quotes.length);
    for (const quote of parsed.quotes) {
      assert.equal(quote.status, "published");
      assert.equal(Object.keys(quote.translations).length, quoteLocales.length);
      assert.equal(quote.translations.en, quote.text);
      for (const locale of quoteLocales) {
        const value = quote.translations[locale] ?? "";
        assert.ok(value.trim().length > 0, `${quote.author} quote translation.${locale}`);
        assert.doesNotMatch(value, /\?{2,}/, `${quote.author} translation.${locale} has replacement placeholders`);
        localizedText[locale].push(value);
        if (locale === "ar") assert.match(value, /\p{Script=Arabic}/u, `${quote.author} Arabic translation`);
        if (locale === "zh") assert.match(value, /\p{Script=Han}/u, `${quote.author} Chinese translation`);
      }
      assert.ok(authorSlugs.has(quote.author), `${quote.author} author reference`);
      assert.ok(themeSlugs.has(quote.theme), `${quote.theme} theme reference`);
      assert.ok(quote.source?.title.en, `${quote.author} source title`);
      assert.match(quote.source?.reference ?? "", /Project Gutenberg plain text, ebook #\d+/);
      assert.match(quote.source?.reference ?? "", /https:\/\/raw\.githubusercontent\.com\/GITenberg\//);
      assert.ok(!/\b(?:Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|etc)\.$/i.test(quote.text), `${quote.author} quote ends at an abbreviation`);
      assert.ok(!/(?:\.{2,}|(?:\.\s+){2,})$/.test(quote.text), `${quote.author} quote ends with an ellipsis`);
      assert.ok(!existingSignatures.has(signature(quote)), `${quote.author} quote duplicates the first batch`);
    }
    for (const locale of ["fr", "es", "pt", "de", "it"] as const) {
      assert.match(localizedText[locale].join(" "), expectedAccents[locale], `${locale} translations retain accents`);
    }
  });

  it("provides 100 new sourced, translated, published quotes with valid catalogue references", async () => {
    const [batchInput, firstInput, secondInput, authorInput, themeInput] = await Promise.all([
      readFile(new URL("../../data/catalogue-quotes.v3.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-quotes.v1.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-quotes.v2.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-authors.v1.json", import.meta.url), "utf8"),
      readFile(new URL("../../data/catalogue-themes.v1.json", import.meta.url), "utf8"),
    ]);
    const parsed = parseCatalogueImport(JSON.parse(batchInput));
    const first = parseCatalogueImport(JSON.parse(firstInput));
    const second = parseCatalogueImport(JSON.parse(secondInput));
    const authors = parseCatalogueImport(JSON.parse(authorInput)).authors;
    const themes = parseCatalogueImport(JSON.parse(themeInput)).themes;
    const authorSlugs = new Set([...authors, ...first.authors, ...second.authors].map((author) => author.slug));
    const themeSlugs = new Set(themes.map((theme) => theme.slug));
    const signature = (quote: (typeof parsed.quotes)[number]) =>
      `${quote.author}\u0000${quote.language}\u0000${quote.text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()}`;
    const previousSignatures = new Set([...first.quotes, ...second.quotes].map(signature));
    const batchSignatures = new Set<string>();
    const localizedText = { fr: [], es: [], pt: [], de: [], it: [] } as Record<"fr" | "es" | "pt" | "de" | "it", string[]>;
    const expectedAccents = {
      fr: /[\u00e0\u00e2\u00e7\u00e9\u00e8\u00ea\u00eb\u00ee\u00ef\u00f4\u00f9\u00fb\u00fc\u00ff\u0153\u00e6]/i,
      es: /[\u00e1\u00e9\u00ed\u00f3\u00fa\u00fc\u00f1]/i,
      pt: /[\u00e1\u00e0\u00e2\u00e3\u00e7\u00e9\u00ea\u00ed\u00f3\u00f5\u00f4\u00fa\u00fc]/i,
      de: /[\u00e4\u00f6\u00fc\u00df]/i,
      it: /[\u00e0\u00e8\u00e9\u00ec\u00ed\u00f2\u00f3\u00f9]/i,
    };

    assert.equal(parsed.quotes.length, 100);
    for (const quote of parsed.quotes) {
      const currentSignature = signature(quote);
      assert.ok(!batchSignatures.has(currentSignature), `${quote.author} duplicates another v3 quote`);
      assert.ok(!previousSignatures.has(currentSignature), `${quote.author} duplicates a previous quote batch`);
      batchSignatures.add(currentSignature);

      assert.equal(quote.status, "published");
      assert.equal(quote.translations.en, quote.text);
      assert.deepEqual(Object.keys(quote.translations).sort(), ["ar", "de", "en", "es", "fr", "it", "pt", "zh"]);
      assert.ok(authorSlugs.has(quote.author), `${quote.author} author reference`);
      assert.ok(themeSlugs.has(quote.theme), `${quote.theme} theme reference`);
      assert.ok(quote.source?.title.en, `${quote.author} source title`);
      assert.match(quote.source?.reference ?? "", /Project Gutenberg plain text, ebook #\d+/);
      assert.match(quote.source?.reference ?? "", /https:\/\/raw\.githubusercontent\.com\/GITenberg\//);
      assert.match(quote.translations.ar ?? "", /\p{Script=Arabic}/u, `${quote.author} Arabic translation`);
      assert.match(quote.translations.zh ?? "", /\p{Script=Han}/u, `${quote.author} Chinese translation`);
      for (const locale of Object.keys(localizedText) as Array<keyof typeof localizedText>) {
        const translation = quote.translations[locale];
        assert.ok(translation, `${quote.author} quote translation.${locale}`);
        assert.notEqual(translation, quote.text, `${quote.author} ${locale} translation falls back to English`);
        localizedText[locale].push(translation);
      }
    }
    for (const locale of Object.keys(expectedAccents) as Array<keyof typeof expectedAccents>) {
      assert.match(localizedText[locale].join(" "), expectedAccents[locale], `${locale} translations retain accents`);
    }
  });

  it("parses localized theme, author and quote records with defaults", () => {
    const parsed = parseCatalogueImport(validDocument);
    assert.equal(parsed.version, 1);
    assert.equal(parsed.themes[0].category, "general");
    assert.equal(parsed.authors[0].category, "science");
    assert.equal(parsed.quotes[0].status, "published");
    assert.equal(parsed.quotes[0].source?.reference, "1.1");
    assert.equal(parseCatalogueImport({ ...validDocument, quotes: [{ ...validDocument.quotes[0], status: undefined }] }).quotes[0].status, "draft");
  });

  it("requires English fallback strings, supported translation locales, and valid categories", () => {
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, themes: [{ ...validDocument.themes[0], name: { fr: "Esprit" } }] }),
      /name\.en is required/,
    );
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, quotes: [{ ...validDocument.quotes[0], translations: { xx: "Unsupported" } }] }),
      /not a supported site locale/,
    );
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, authors: [{ ...validDocument.authors[0], category: "unknown" }] }),
      /category must be one of/,
    );
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, themes: [{ ...validDocument.themes[0], category: "unknown" }] }),
      /category must be one of/,
    );
  });

  it("rejects duplicated records, invalid references, and unsupported versions", () => {
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, authors: [...validDocument.authors, validDocument.authors[0]] }),
      /authors contains duplicate/,
    );
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, quotes: [{ ...validDocument.quotes[0], author: "Unknown" }] }),
      /author must be a lowercase slug/,
    );
    assert.throws(() => parseCatalogueImport({ ...validDocument, version: 2 }), /version must be 1/);
    assert.throws(() => parseCatalogueImport({ ...validDocument, unexpected: true }), /unsupported field/);
    assert.throws(
      () => parseCatalogueImport({ ...validDocument, quotes: [{ ...validDocument.quotes[0], addedAt: "2026-02-31" }] }),
      /real YYYY-MM-DD date/,
    );
  });
});
