import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES, type Locale } from "./config.ts";
import { interpolate } from "./format.ts";
import { getMessages } from "./messages.ts";
import { DEMO_AUTHORS } from "../quotes/data.ts";
import { QUOTE_THEMES, pickLocalized } from "../quotes/types.ts";

type Tree = { [key: string]: string | Tree };

/** "hero.title" => "..." for every leaf. */
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

async function load(locale: Locale): Promise<Record<string, string>> {
  return flatten((await getMessages(locale)) as unknown as Tree);
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

/**
 * Strings that are legitimately the same as English in some languages: a brand, a loanword
 * (Story) or a word that happens to be identical (Source, Contact, Formats).
 */
const MAY_EQUAL_ENGLISH = new Set([
  "footer.rights",
  "preview.formats.story",
  "preview.formats.portrait",
  "controls.themeSystem",
  "header.nav.account",
  "demo.source",
  "demo.originalIn",
  "customize.formats.title",
  "footer.legal.contact",
  "footer.legalTitle",
  "create.originalOption",
  "create.backgroundImage",
  "create.elementLogo",
  "create.elementSource",
  "create.fontElegant",
  "create.fontSerif",
  "create.tabContent",
  "create.tabStyle",
  "create.tabFormat",
  "authors.categories.art",
  "authors.categories.manga",
  "authors.categories.science",
  "authors.categories.sports",
  "authors.categories.leadership",
  "authors.categories.architecture",
  "authors.categories.religion",
  "authors.categories.comics",
  "authors.categories.exploration",
  "create.styleLabel",
  "create.formatLabel",
  "create.sizeNote",
  "header.homeLabel", // "Quotes, home": Italian says "home" too
  // Patterns made of placeholders and punctuation only, or that read the same in several languages.
  "quotePage.metaTitle",
  "pager.titleSuffix",
  "pager.current",
  // Brand names are written the same in every language.
  "account.share.facebook",
  "account.share.tiktok",
  "account.share.youtube",
]);

describe("dictionaries", async () => {
  const english = await load("en");
  const keys = Object.keys(english).sort();

  it("has the same keys in every language as in English: none missing, none extra", async () => {
    for (const locale of LOCALES) {
      assert.deepEqual(Object.keys(await load(locale)).sort(), keys, locale);
    }
  });

  it("has no empty value and no stray space at either end", async () => {
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(await load(locale))) {
        assert.ok(value.trim().length > 0, `${locale} ${key} is empty`);
        assert.equal(value, value.trim(), `${locale} ${key} has a space at an end`);
      }
    }
  });

  it("uses the same placeholders as English in every string", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const key of keys) assert.deepEqual(placeholders(messages[key]), placeholders(english[key]), `${locale} ${key}`);
    }
  });

  it("is actually translated: a value equal to English must be on the short list of exceptions", async () => {
    const untranslated: string[] = [];
    for (const locale of LOCALES.filter((code) => code !== "en")) {
      const messages = await load(locale);
      for (const key of keys) {
        if (messages[key] === english[key] && !MAY_EQUAL_ENGLISH.has(key)) untranslated.push(`${locale} ${key}`);
      }
    }
    assert.deepEqual(untranslated, []);
  });

  it("labels every quote topic", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const theme of QUOTE_THEMES) assert.ok(messages[`themes.${theme}`], `${locale} themes.${theme}`);
    }
  });

  it("keeps every page title and description within what a search result shows", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const [title, description] of [["meta.title", "meta.description"], ["create.metaTitle", "create.metaDescription"], ["quotes.metaTitle", "quotes.metaDescription"], ["topics.metaTitle", "topics.metaDescription"], ["authors.metaTitle", "authors.metaDescription"]]) {
        assert.ok(messages[title].length <= 60, `${locale} ${title} is ${messages[title].length} characters`);
        assert.ok(messages[description].length <= 175, `${locale} ${description} is ${messages[description].length} characters`);
        if (locale === "zh") continue; // a Chinese character carries much more than a Latin one
        assert.ok(messages[description].length >= 100, `${locale} ${description} is short (${messages[description].length})`);
      }
    }
  });

  it("gives every page in every language its own title and description, so none looks like a duplicate", async () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const key of ["meta.title", "create.metaTitle", "quotes.metaTitle", "topics.metaTitle", "authors.metaTitle"]) titles.add(messages[key]);
      for (const key of ["meta.description", "create.metaDescription", "quotes.metaDescription", "topics.metaDescription", "authors.metaDescription"]) descriptions.add(messages[key]);
    }
    assert.equal(titles.size, LOCALES.length * 5);
    assert.equal(descriptions.size, LOCALES.length * 5);
  });

  it("no longer presents the library as being prepared, or its quotes as demonstrations", async () => {
    const stale = /bientôt|en préparation|démonstration|demo|soon|prepar|prontas? em breve|em breve|in Vorbereitung|bald|presto|muy pronto|pronto listas|قريبًا|قيد الإعداد|تجريبي|很快|筹备|演示/i;
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const key of ["meta.description", "quotes.metaDescription", "authors.metaDescription", "topics.metaDescription", "footer.tagline"]) {
        assert.doesNotMatch(messages[key], stale, `${locale} ${key}: ${messages[key]}`);
      }
    }
  });

  it("describes every quote topic in one line, in every language", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const theme of QUOTE_THEMES) {
        const text = messages[`topics.descriptions.${theme}`];
        assert.ok(text && text.length >= 12 && text.length <= 90, `${locale} topics.descriptions.${theme}`);
      }
    }
  });

  it("gives each topic page a title that fits a search result and a description that leaves room for a quote, whatever the topic", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const theme of QUOTE_THEMES) {
        const values = { topic: messages[`themes.${theme}`], quote: "" };
        const title = interpolate(messages["topics.themeMetaTitle"], values);
        const sentence = interpolate(messages["topics.themeMetaDescription"], values).trim();
        assert.ok(title.length <= 60, `${locale} ${theme} title is ${title.length} characters: ${title}`);
        // The quote takes what is left of 160 characters (seo.ts keeps at least 40 for it).
        assert.ok(sentence.length <= 120, `${locale} ${theme} the sentence around the quote is ${sentence.length} characters`);
      }
    }
  });

  it("gives every topic page its own title, so no two look like duplicates", async () => {
    const titles = new Set<string>();
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const theme of QUOTE_THEMES) {
        titles.add(interpolate(messages["topics.themeMetaTitle"], { topic: messages[`themes.${theme}`], description: "" }));
      }
    }
    assert.equal(titles.size, LOCALES.length * QUOTE_THEMES.length);
  });

  it("gives each author page a title that fits a search result and a description that leaves room for a quote, whoever the author", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const author of DEMO_AUTHORS) {
        const values = { author: pickLocalized(author.name, locale), quote: "" };
        const title = interpolate(messages["authors.authorMetaTitle"], values);
        const sentence = interpolate(messages["authors.authorMetaDescription"], values).trim();
        assert.ok(title.length <= 60, `${locale} ${author.slug} title is ${title.length} characters: ${title}`);
        assert.ok(sentence.length <= 120, `${locale} ${author.slug} the sentence around the quote is ${sentence.length} characters`);
      }
    }
  });

  it("gives the page of a quote a title and a description with room for its words, in every language", async () => {
    for (const locale of LOCALES) {
      const messages = await load(locale);
      const title = interpolate(messages["quotePage.metaTitle"], { author: "Marcus Aurelius", quote: "" });
      const sentence = interpolate(messages["quotePage.metaDescription"], { author: "Marcus Aurelius", quote: "" }).trim();
      assert.ok(title.length <= 30, `${locale} quotePage.metaTitle leaves too little room: ${title}`);
      assert.ok(sentence.length <= 110, `${locale} quotePage.metaDescription leaves too little room: ${sentence.length} characters`);
      assert.ok(messages["quotePage.metaTitle"].includes("{quote}") && messages["quotePage.metaDescription"].includes("{quote}"), locale);
    }
  });

  it("gives every author page its own title, so no two look like duplicates", async () => {
    const titles = new Set<string>();
    for (const locale of LOCALES) {
      const messages = await load(locale);
      for (const author of DEMO_AUTHORS) {
        titles.add(interpolate(messages["authors.authorMetaTitle"], { author: pickLocalized(author.name, locale), description: "" }));
      }
    }
    // "Seneca" is written the same in English and German: the same title in two languages is not a duplicate on one page.
    assert.ok(titles.size >= LOCALES.length * DEMO_AUTHORS.length - 2, `${titles.size} different titles`);
  });

  it("follows French typography: a no-break space before ? ! : ; and never a plain space", async () => {
    for (const [key, value] of Object.entries(await load("fr"))) {
      assert.doesNotMatch(value, /[^ ][?!:;]/, `fr ${key}: ${value}`);
      assert.doesNotMatch(value, / [?!:;]/, `fr ${key}: plain space before punctuation`);
    }
  });

  it("writes no long dash in the interface text", async () => {
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(await load(locale))) {
        assert.doesNotMatch(value, /[\u2014\u2015]/, `${locale} ${key}`);
      }
    }
  });
});
