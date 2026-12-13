import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PORTRAIT_ORIGIN } from "./authors/portrait-origin.ts";
import type { Portrait } from "./authors/portraits.ts";
import { LOCALES, LOCALE_INFO } from "./i18n/config.ts";
import { getMessages } from "./i18n/messages.ts";
import { DEMO_AUTHORS, DEMO_QUOTES } from "./quotes/data.ts";
import { presentQuote } from "./quotes/present.ts";
import { QUOTE_THEMES, pickLocalized, type Quote } from "./quotes/types.ts";
import { OG_HEIGHT, OG_IMAGE_PATH, OG_WIDTH, SITEMAP_URL_LIMIT, alternatePaths, alternateUrls, authorAbout, authorMetadata, authorsBreadcrumbJsonLd, authorsMetadata, collectionJsonLd, createMetadata, creatorJsonLd, excerpt, homeMetadata, personDetails, pagedTitle, quoteBreadcrumbJsonLd, quoteJsonLd, quoteMetadata, quotesMetadata, sitemapPages, topicMetadata, topicsBreadcrumbJsonLd, topicsMetadata, websiteJsonLd } from "./seo.ts";
import { ACCOUNT_PAGES, DEFAULT_SITE_URL, PAGE_PATHS, SITE, absoluteUrl, isPagePath, isPrivatePage, localePath, publicCreationPath, quotePath, resolveSiteUrl, topicPath, authorPath } from "./site.ts";

describe("site address", () => {
  it("defaults to the address that serves the pages, never to a www address", () => {
    assert.equal(DEFAULT_SITE_URL, "https://quotes.codigone.com");
    for (const unset of [undefined, "", "   ", "/"]) assert.equal(resolveSiteUrl(unset), DEFAULT_SITE_URL, String(unset));
    assert.equal(resolveSiteUrl("  https://staging.example.org//  "), "https://staging.example.org");
    if (!process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
      assert.equal(SITE.url, DEFAULT_SITE_URL);
      assert.ok(!/^https?:\/\/www\./.test(SITE.url));
    }
  });

  it("builds absolute URLs without a doubled or trailing slash", () => {
    assert.ok(!SITE.url.endsWith("/"));
    assert.equal(absoluteUrl("/"), SITE.url);
    assert.equal(absoluteUrl("/fr"), `${SITE.url}/fr`);
    assert.equal(localePath("zh"), "/zh");
  });
});

describe("hreflang", () => {
  it("lists every language once, with the right code for Chinese, plus x-default pointing at English", () => {
    const paths = alternatePaths();
    assert.equal(Object.keys(paths).length, LOCALES.length + 1);
    for (const locale of LOCALES) assert.equal(paths[LOCALE_INFO[locale].htmlLang], `/${locale}`);
    assert.equal(paths["zh-Hans"], "/zh");
    assert.equal(paths["x-default"], "/en");
    assert.ok(!("zh" in paths));
  });

  it("gives the sitemap absolute URLs", () => {
    for (const url of Object.values(alternateUrls())) assert.ok(url.startsWith(SITE.url), url);
  });
});

describe("home page metadata", () => {
  it("is complete and specific to each language", async () => {
    const seen = new Set<string>();
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const meta = homeMetadata(locale, messages);
      const og = meta.openGraph as Record<string, unknown>;
      const twitter = meta.twitter as Record<string, unknown>;

      assert.deepEqual(meta.title, { absolute: messages.meta.title }, locale);
      assert.equal(meta.description, messages.meta.description);
      assert.equal(meta.alternates?.canonical, `/${locale}`, "each page is its own canonical, never another language");
      assert.deepEqual(meta.alternates?.languages, alternatePaths());
      assert.equal(og.type, "website");
      assert.equal(og.siteName, "Quotes");
      assert.equal(og.locale, LOCALE_INFO[locale].ogLocale);
      assert.equal(og.url, `${SITE.url}/${locale}`);
      assert.equal(og.title, messages.meta.title);
      assert.equal(og.description, messages.meta.description);
      assert.equal((og.alternateLocale as string[]).length, LOCALES.length - 1);
      assert.ok(!(og.alternateLocale as string[]).includes(LOCALE_INFO[locale].ogLocale));
      assert.deepEqual(og.images, [{ url: `${SITE.url}${OG_IMAGE_PATH}`, width: OG_WIDTH, height: OG_HEIGHT, alt: "Quotes" }]);
      assert.equal(twitter.card, "summary_large_image");
      assert.deepEqual(twitter.images, [`${SITE.url}${OG_IMAGE_PATH}`]);
      assert.equal(meta.robots, undefined, "the home pages are meant to be indexed");
      seen.add(og.url as string);
    }
    assert.equal(seen.size, LOCALES.length);
  });
});

describe("structured data", () => {
  it("describes the site and its language, without a search action or anything about the demo quotes", async () => {
    const data = websiteJsonLd("fr", await getMessages("fr"));
    assert.equal(data["@type"], "WebSite");
    assert.equal(data.inLanguage, "fr");
    assert.equal(data.url, `${SITE.url}/fr`);
    const text = JSON.stringify(data);
    assert.ok(!/SearchAction|potentialAction|Quotation|Sénèque|Confucius/.test(text));
  });
});


describe("pages", () => {
  it("lists the home page, the visual creator, the topics, one page per topic and the authors, and refuses anything else", () => {
    assert.deepEqual([...PAGE_PATHS], ["", "/create", "/quotes", "/topics", ...QUOTE_THEMES.map((theme) => `/topics/${theme}`), "/authors", "/search", ...ACCOUNT_PAGES]);
    assert.ok(isPagePath("") && isPagePath("/create") && isPagePath("/quotes") && isPagePath("/topics") && isPagePath("/topics/mind") && isPagePath("/authors"));
    assert.ok(isPagePath("/topics/stoicism") && isPagePath("/authors/new-author"), "valid database slugs reach the route-level lookup");
    for (const bad of ["/", "create", "/Create", "/admin", "/create/", "/quotes/", "/topics/", "/topics/Bad Slug", "/topics/nope/", "/topics/mind/x", "/authors/", "/authors/Bad Slug", "/authors/seneca/x", "/authors/seneca/", null, undefined, 3]) {
      assert.ok(!isPagePath(bad), String(bad));
    }
    for (const author of DEMO_AUTHORS) assert.ok(isPagePath(authorPath(author.slug)), author.slug);
    for (const quote of DEMO_QUOTES) assert.ok(isPagePath(quotePath(quote.id)), quote.id);
    assert.ok(isPagePath("/quotes/q_01b7qar28w"));
    for (const bad of ["/quotes/q_01b7qar28", "/quotes/q_01b7qar28ww", "/quotes/Q_01B7QAR28W", "/quotes/01b7qar28w", "/quotes/q_01b7qar28w/", "/quotes/q_01b7qar28w/x", "/quotes/q_01b7qar28!", "/quotes/seneca", "/quotes/../create"]) {
      assert.ok(!isPagePath(bad), `${bad} is not the address of a quote`);
    }
    assert.equal(quotePath("q_01b7qar28w"), "/quotes/q_01b7qar28w");
    assert.equal(authorPath("seneca"), "/authors/seneca");
    assert.equal(topicPath("mind"), "/topics/mind");
    assert.equal(localePath("fr", topicPath("ethics")), "/fr/topics/ethics");
    assert.equal(localePath("fr", "/create"), "/fr/create");
    assert.equal(localePath("fr"), "/fr");
  });

  it("knows the account pages and the public address of a creation, and keeps them out of any listing", () => {
    for (const page of ACCOUNT_PAGES) {
      assert.ok(isPagePath(page), page);
      assert.ok(isPrivatePage(page), page);
    }
    assert.ok(isPagePath("/c/abcdefghij") && isPrivatePage("/c/abcdefghij"));
    assert.equal(publicCreationPath("abcdefghij"), "/c/abcdefghij");
    for (const bad of ["/c/", "/c/short", "/c/ABCDEFGHIJ", "/c/abcdefghij/", "/c/abcdefghij/image", "/c/abcdefghi!", "/account/", "/account/settings/", "/account/other", "/login/x"]) {
      assert.ok(!isPagePath(bad), bad);
    }
    for (const page of ["", "/create", "/quotes", "/topics", "/topics/mind", "/authors", "/authors/seneca"] as const) assert.ok(!isPrivatePage(page), page);
  });

  it("gives the creator its own hreflang alternates, one per language plus x-default", () => {
    const paths = alternatePaths("/create");
    assert.equal(Object.keys(paths).length, LOCALES.length + 1);
    for (const locale of LOCALES) assert.equal(paths[LOCALE_INFO[locale].htmlLang], `/${locale}/create`);
    assert.equal(paths["zh-Hans"], "/zh/create");
    assert.equal(paths["x-default"], "/en/create");
    for (const url of Object.values(alternateUrls("/create"))) assert.ok(url.startsWith(`${SITE.url}/`) && url.endsWith("/create"), url);
  });

  it("has complete metadata for the creator in every language, each canonical to itself", async () => {
    const seen = new Set<string>();
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const meta = createMetadata(locale, messages);
      const og = meta.openGraph as Record<string, unknown>;
      assert.deepEqual(meta.title, { absolute: messages.create.metaTitle }, locale);
      assert.equal(meta.description, messages.create.metaDescription);
      assert.equal(meta.alternates?.canonical, `/${locale}/create`);
      assert.deepEqual(meta.alternates?.languages, alternatePaths("/create"));
      assert.equal(og.url, `${SITE.url}/${locale}/create`);
      assert.equal(og.locale, LOCALE_INFO[locale].ogLocale);
      assert.equal((og.alternateLocale as string[]).length, LOCALES.length - 1);
      assert.deepEqual(og.images, [{ url: `${SITE.url}${OG_IMAGE_PATH}`, width: OG_WIDTH, height: OG_HEIGHT, alt: "Quotes" }]);
      assert.equal(meta.robots, undefined, "the creator is meant to be indexed");
      seen.add(og.url as string);
    }
    assert.equal(seen.size, LOCALES.length);
  });

  it("describes the creator as a free web application, with nothing from the demo quotes", async () => {
    const data = creatorJsonLd("fr", await getMessages("fr"));
    assert.equal(data["@type"], "WebApplication");
    assert.equal(data.isAccessibleForFree, true);
    assert.equal(data.inLanguage, "fr");
    assert.equal(data.url, `${SITE.url}/fr/create`);
    assert.ok(!/Sénèque|Confucius|Lucilius/.test(JSON.stringify(data)));
  });
});

describe("topic pages", () => {
  it("gives the topics page and every topic page complete metadata, each canonical to itself", async () => {
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const list = topicsMetadata(locale, messages, true);
      assert.deepEqual(list.title, { absolute: messages.topics.metaTitle }, locale);
      assert.equal(list.alternates?.canonical, `/${locale}/topics`);
      assert.deepEqual(list.alternates?.languages, alternatePaths("/topics"));
      assert.equal(list.robots, undefined, "indexable pages carry no robots directive");

      for (const theme of QUOTE_THEMES) {
        const meta = topicMetadata(locale, messages, theme, true);
        const og = meta.openGraph as Record<string, unknown>;
        assert.equal(meta.alternates?.canonical, `/${locale}/topics/${theme}`);
        assert.deepEqual(meta.alternates?.languages, alternatePaths(`/topics/${theme}`));
        assert.equal(og.url, `${SITE.url}/${locale}/topics/${theme}`);
        const title = (meta.title as { absolute: string }).absolute;
        assert.ok(title.includes(messages.themes[theme]), `${locale} ${theme}: the title names the topic`);
        assert.ok(!/\{\w+\}/.test(title + String(meta.description)), `${locale} ${theme}: no placeholder left`);
        assert.ok(!/[:：]$/.test(String(meta.description)), `${locale} ${theme}: no quote to show, so the sentence does not end on a colon`);

        const sampled = topicMetadata(locale, messages, theme, true, undefined, { quote: "A line from the topic that a search result can show." });
        assert.ok(String(sampled.description).includes("A line from the topic"), `${locale} ${theme}: the description shows words of the topic`);
        assert.ok(String(sampled.description).length <= 160, `${locale} ${theme}: ${String(sampled.description).length} characters`);
      }
    }
  });

  it("gives the second page of a topic its own address, title and alternates", async () => {
    const messages = await getMessages("fr");
    const meta = topicMetadata("fr", messages, "mind", true, undefined, { pageNumber: 2, quote: "Une citation." });
    const og = meta.openGraph as Record<string, unknown>;
    assert.equal(meta.alternates?.canonical, "/fr/topics/mind?page=2");
    assert.equal(meta.alternates?.languages?.["en"], "/en/topics/mind?page=2");
    assert.equal(og.url, `${SITE.url}/fr/topics/mind?page=2`);
    assert.ok((meta.title as { absolute: string }).absolute.endsWith("(page 2)"));
    const first = topicMetadata("fr", messages, "mind", true);
    assert.notEqual((first.title as { absolute: string }).absolute, (meta.title as { absolute: string }).absolute);
    assert.equal(first.alternates?.canonical, "/fr/topics/mind", "the first page keeps the plain address");
  });

  it("asks search engines to leave a page out until it is worth indexing, but lets them follow its links", async () => {
    const messages = await getMessages("en");
    for (const meta of [topicsMetadata("en", messages, false), topicMetadata("en", messages, "mind", false)]) {
      assert.deepEqual(meta.robots, { index: false, follow: true });
      assert.ok(meta.alternates?.canonical, "still has its canonical address");
    }
  });

  it("describes where a topic sits, with names and addresses only", async () => {
    const messages = await getMessages("fr");
    const list = topicsBreadcrumbJsonLd("fr", messages) as { itemListElement: Array<{ position: number; name: string; item: string }> };
    assert.deepEqual(list.itemListElement.map((entry) => entry.item), [`${SITE.url}/fr`, `${SITE.url}/fr/topics`]);
    const one = topicsBreadcrumbJsonLd("fr", messages, "ethics") as { "@type": string; itemListElement: Array<{ position: number; name: string; item: string }> };
    assert.equal(one["@type"], "BreadcrumbList");
    assert.deepEqual(one.itemListElement.map((entry) => entry.position), [1, 2, 3]);
    assert.deepEqual(one.itemListElement.map((entry) => entry.name), ["Quotes", messages.topics.title, messages.themes.ethics]);
    assert.equal(one.itemListElement[2].item, `${SITE.url}/fr/topics/ethics`);
  });
});

describe("short texts for titles and descriptions", () => {
  it("keeps a text that fits, as it is", () => {
    assert.equal(excerpt("Know thyself.", 40), "Know thyself.");
    assert.equal(excerpt("  Know \n  thyself.  ", 40), "Know thyself.");
  });

  it("cuts at a word and adds an ellipsis, never past the limit", () => {
    const text = "We suffer more often in imagination than in reality, and a quiet mind is worth more than a loud victory.";
    const cut = excerpt(text, 40);
    assert.ok([...cut].length <= 40, cut);
    assert.ok(cut.endsWith("…"), cut);
    assert.ok(text.startsWith(cut.slice(0, -1)), "what is kept is the start of the text");
    assert.ok(!/[\s,;:.-]…$/.test(cut), "no dangling punctuation before the ellipsis");
    assert.match(cut.slice(0, -1), /[a-z]$/, "ends on a whole word");
  });

  it("cuts Chinese, which has no spaces, at the limit, and never splits a character", () => {
    const text = "大多数人过着悄无声息的绝望生活。所谓认命，不过是已经确认的绝望。".repeat(3);
    const cut = excerpt(text, 20);
    assert.equal([...cut].length, 20);
    assert.ok(cut.endsWith("…"));
    const emoji = excerpt("a😀b😀c😀d😀e😀f", 6);
    assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])/.test(emoji), "no half of a surrogate pair");
  });

  it("titles page 2 of a list differently from page 1", async () => {
    const messages = await getMessages("de");
    assert.equal(pagedTitle(messages, "Seneca: Zitate", 1), "Seneca: Zitate");
    assert.equal(pagedTitle(messages, "Seneca: Zitate", 3), "Seneca: Zitate (Seite 3)");
  });

  it("gives the later pages of a list their own hreflang alternates", () => {
    assert.deepEqual(alternatePaths("/authors/seneca", 1), alternatePaths("/authors/seneca"));
    const second = alternatePaths("/authors/seneca", 2);
    assert.equal(second["zh-Hans"], "/zh/authors/seneca?page=2");
    assert.equal(second["x-default"], "/en/authors/seneca?page=2");
  });
});

describe("the page of one quote", () => {
  const real: Quote = { ...DEMO_QUOTES[0], id: "q_abcdefghij", isDemo: false };

  it("has complete metadata in every language, canonical to itself, with the quote in the title and the description", async () => {
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const view = presentQuote(real, locale);
      const meta = quoteMetadata(locale, messages, view, true);
      const og = meta.openGraph as Record<string, unknown>;
      const title = (meta.title as { absolute: string }).absolute;
      const description = String(meta.description);
      assert.equal(meta.alternates?.canonical, `/${locale}/quotes/q_abcdefghij`);
      assert.deepEqual(meta.alternates?.languages, alternatePaths("/quotes/q_abcdefghij"));
      assert.equal(og.url, `${SITE.url}/${locale}/quotes/q_abcdefghij`);
      assert.ok(title.includes(view.author), `${locale}: the title names the author`);
      assert.ok([...title].length <= 62, `${locale}: title is ${[...title].length} characters: ${title}`);
      assert.ok(description.length <= 165, `${locale}: description is ${description.length} characters`);
      assert.ok(!/\{\w+\}/.test(title + description), `${locale}: no placeholder left`);
      assert.ok(description.includes(view.author), `${locale}: the description names the author`);
      assert.equal(meta.robots, undefined, "a real quote is meant to be indexed");
    }
  });

  it("is kept out of search when the quote is a demo one", async () => {
    const messages = await getMessages("en");
    const meta = quoteMetadata("en", messages, presentQuote(DEMO_QUOTES[0], "en"), false);
    assert.deepEqual(meta.robots, { index: false, follow: true });
  });

  it("shortens a long quote at a word for the title and for the description", async () => {
    const long: Quote = { ...real, translations: {}, text: "Quote words that go on and on, and on again, well past anything that fits in a title or a result. ".repeat(4).trim(), originalLanguage: "en" };
    const messages = await getMessages("en");
    const meta = quoteMetadata("en", messages, presentQuote(long, "en"), true);
    const title = (meta.title as { absolute: string }).absolute;
    assert.ok(title.length <= 62, title);
    assert.ok(title.includes("…"), title);
    assert.ok(String(meta.description).length <= 165);
  });

  it("describes where the quote sits and what it says, as a Quotation", async () => {
    const messages = await getMessages("fr");
    const view = presentQuote(real, "fr");
    const trail = quoteBreadcrumbJsonLd("fr", messages, view) as { itemListElement: Array<{ position: number; item: string }> };
    assert.deepEqual(trail.itemListElement.map((entry) => entry.position), [1, 2, 3, 4]);
    assert.deepEqual(trail.itemListElement.map((entry) => entry.item), [
      `${SITE.url}/fr`,
      `${SITE.url}/fr/quotes`,
      `${SITE.url}/fr/authors/${real.author.slug}`,
      `${SITE.url}/fr/quotes/q_abcdefghij`,
    ]);

    const data = quoteJsonLd("fr", real, view, { name: "Esprit", path: "/fr/topics/mind" }) as Record<string, unknown>;
    assert.equal(data["@type"], "Quotation");
    assert.equal(data.url, `${SITE.url}/fr/quotes/q_abcdefghij`);
    assert.equal(data.text, view.text, "the words the visitor reads");
    assert.equal(data.inLanguage, view.textLang);
    assert.deepEqual(data.creator, { "@type": "Person", name: view.author, url: `${SITE.url}/fr/authors/${real.author.slug}` });
    assert.ok(!("spokenByCharacter" in data));
    assert.deepEqual(data.about, { "@type": "Thing", name: "Esprit", url: `${SITE.url}/fr/topics/mind` });
    assert.equal(data.datePublished, real.addedAt);
    assert.equal(data.isAccessibleForFree, true);
  });

  it("names a character as the one who speaks the line, never as its creator", async () => {
    const holmes: Quote = { ...real, author: { ...real.author, slug: "sherlock-holmes", name: { en: "Sherlock Holmes" }, category: "fiction" } };
    const data = quoteJsonLd("en", holmes, presentQuote(holmes, "en"), { name: "Mind", path: "/en/topics/mind" }) as Record<string, unknown>;
    assert.ok(!("creator" in data), "the author of the book is not known here, and the character did not write it");
    assert.equal((data.spokenByCharacter as { name: string }).name, "Sherlock Holmes");
    assert.equal((authorAbout("en", holmes.author) as { "@type": string })["@type"], "Thing");
    assert.equal((authorAbout("en", real.author) as { "@type": string })["@type"], "Person");
  });

  describe("a portrait in the structured data", () => {
    const portrait: Portrait = {
      key: "authors/seneca-3f2a9c1d.jpg",
      width: 500,
      height: 617,
      wikidata: "Q2054",
      wikipedia: "Seneca the Younger",
      file: "Seneca.jpg",
      page: "https://commons.wikimedia.org/wiki/File:Seneca.jpg",
      licence: { kind: "cc-by-sa", label: "CC BY-SA 3.0", url: "https://creativecommons.org/licenses/by-sa/3.0" },
      credit: "Calidius",
      sha256: "0".repeat(64),
    };

    it("adds the picture with its credit and licence, and the pages that say which person this is", () => {
      const details = personDetails(portrait) as { image: Record<string, unknown>; sameAs: string[] };
      assert.deepEqual(details.image, {
        "@type": "ImageObject",
        url: `${PORTRAIT_ORIGIN}/authors/seneca-3f2a9c1d.jpg`,
        contentUrl: `${PORTRAIT_ORIGIN}/authors/seneca-3f2a9c1d.jpg`,
        width: 500,
        height: 617,
        creditText: "Calidius",
        license: "https://creativecommons.org/licenses/by-sa/3.0",
        acquireLicensePage: "https://commons.wikimedia.org/wiki/File:Seneca.jpg",
      });
      assert.deepEqual(details.sameAs, ["https://en.wikipedia.org/wiki/Seneca_the_Younger", "https://www.wikidata.org/wiki/Q2054"]);
    });

    it("leaves out the credit and licence a public domain picture does not have, and adds nothing without a portrait", () => {
      const open = personDetails({ ...portrait, credit: "Unknown author", licence: { kind: "public-domain", label: "Public domain", url: null }, wikipedia: null }) as { image: Record<string, unknown>; sameAs: string[] };
      assert.ok(!("creditText" in open.image) && !("license" in open.image));
      assert.deepEqual(open.sameAs, ["https://www.wikidata.org/wiki/Q2054"]);
      assert.deepEqual(personDetails(null), {});
      assert.deepEqual(personDetails(undefined), {});
    });

    it("goes into the person of the author page and of the quote page, never into a character", () => {
      const about = authorAbout("en", real.author, portrait) as Record<string, unknown>;
      assert.equal(about["@type"], "Person");
      assert.ok("image" in about && "sameAs" in about);
      const holmes = { ...real.author, slug: "sherlock-holmes", category: "fiction" as const };
      const thing = authorAbout("en", holmes, portrait) as Record<string, unknown>;
      assert.equal(thing["@type"], "Thing");
      assert.ok(!("image" in thing) && !("sameAs" in thing));
      const quote = quoteJsonLd("en", real, presentQuote(real, "en"), { name: "Mind", path: "/en/topics/mind" }, portrait) as { creator: Record<string, unknown> };
      assert.ok("image" in quote.creator && "sameAs" in quote.creator);
      assert.ok(!("image" in (authorAbout("en", real.author) as Record<string, unknown>)));
    });
  });

  it("names the work a quote comes from, not the long reference sentence", async () => {
    const data = quoteJsonLd("en", { ...real, source: { title: { en: "Walden" }, reference: "Paragraph 25 in the Project Gutenberg plain text" } }, presentQuote(real, "en"), { name: "Life", path: "/en/topics/life" }) as Record<string, unknown>;
    assert.deepEqual(data.isBasedOn, { "@type": "CreativeWork", name: "Walden" });
    assert.ok(!JSON.stringify(data).includes("Paragraph"));
  });
});

describe("structured data for a list of quotes", () => {
  it("lists the pages of the quotes it shows, numbered across the pages of the list", () => {
    const data = collectionJsonLd("en", { page: "/quotes", number: 2, name: "Quotes", description: "All of them.", quoteIds: ["q_aaaaaaaaaa", "q_bbbbbbbbbb"] }) as {
      "@type": string;
      url: string;
      mainEntity: { numberOfItems: number; itemListElement: Array<{ position: number; url: string }> };
    };
    assert.equal(data["@type"], "CollectionPage");
    assert.equal(data.url, `${SITE.url}/en/quotes?page=2`);
    assert.equal(data.mainEntity.numberOfItems, 2);
    assert.deepEqual(data.mainEntity.itemListElement.map((item) => item.position), [51, 52]);
    assert.deepEqual(data.mainEntity.itemListElement.map((item) => item.url), [`${SITE.url}/en/quotes/q_aaaaaaaaaa`, `${SITE.url}/en/quotes/q_bbbbbbbbbb`]);
  });

  it("asks for the quotes page 2 with its own title and a canonical that is page 2", async () => {
    const messages = await getMessages("en");
    const meta = quotesMetadata("en", messages, true, 2);
    assert.equal(meta.alternates?.canonical, "/en/quotes?page=2");
    assert.ok((meta.title as { absolute: string }).absolute.endsWith("(page 2)"));
  });
});

describe("the sitemap's pages", () => {
  const index = {
    quotes: [
      { id: "q_aaaaaaaaaa", addedAt: "2026-12-06" },
      { id: "q_bbbbbbbbbb", addedAt: "2026-12-04" },
      { id: "q_cccccccccc", addedAt: "2026-12-02" },
    ],
    authors: [
      { slug: "seneca", quoteCount: 2, lastAdded: "2026-12-06" },
      { slug: "one-quote", quoteCount: 1, lastAdded: "2026-12-04" },
    ],
    themes: [
      { slug: "life", quoteCount: 3, lastAdded: "2026-12-06" },
      { slug: "rare", quoteCount: 1, lastAdded: "2026-12-02" },
    ],
  };

  it("offers every real quote, and only the authors and topics with enough of them", () => {
    const pages = sitemapPages(index).map((entry) => entry.page);
    assert.deepEqual(pages.slice(0, 2), ["", "/create"]);
    for (const quote of index.quotes) assert.ok(pages.includes(quotePath(quote.id)), quote.id);
    assert.ok(pages.includes("/authors/seneca") && !pages.includes("/authors/one-quote"), "an author with a single quote repeats that quote's page");
    assert.ok(pages.includes("/topics/life") && !pages.includes("/topics/rare"));
    assert.ok(pages.includes("/quotes") && pages.includes("/authors") && pages.includes("/topics"));
  });

  it("dates a page from its data, and leaves the home page and the creator undated", () => {
    const byPage = new Map(sitemapPages(index).map((entry) => [entry.page, entry.lastModified]));
    assert.equal(byPage.get(""), undefined);
    assert.equal(byPage.get("/create"), undefined);
    assert.equal(byPage.get(quotePath("q_cccccccccc")), "2026-12-02");
    assert.equal(byPage.get("/authors/seneca"), "2026-12-06");
    assert.equal(byPage.get("/topics/life"), "2026-12-06");
    assert.equal(byPage.get("/quotes"), "2026-12-06", "the list changed when its newest quote arrived");
  });

  it("offers nothing but the home page and the creator for a library with no real quote", () => {
    assert.deepEqual(sitemapPages({ quotes: [], authors: [], themes: [] }), [{ page: "" }, { page: "/create" }]);
  });

  it("stays inside the limit of one sitemap file, keeping the newest quotes", () => {
    const many = Array.from({ length: 9000 }, (_, i) => ({ id: `q_${String(i).padStart(10, "0")}`, addedAt: `2026-01-${String((i % 28) + 1).padStart(2, "0")}` }));
    const pages = sitemapPages({ quotes: many, authors: [], themes: [] });
    assert.ok(pages.length * LOCALES.length <= SITEMAP_URL_LIMIT, `${pages.length * LOCALES.length} URLs`);
    const quotePages = pages.filter((entry) => entry.page.startsWith("/quotes/"));
    assert.ok(quotePages.length > 0 && quotePages.length < many.length, "some quotes were cut back");
    assert.ok(quotePages.every((entry) => (entry.lastModified ?? "") >= "2026-01-01"));
    const newestDay = "2026-01-28";
    assert.equal(quotePages[0].lastModified, newestDay, "the newest quotes come first, so they are the ones kept");
  });
});

describe("author pages", () => {
  it("gives the authors page and every author page complete metadata, each canonical to itself", async () => {
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const list = authorsMetadata(locale, messages, true);
      assert.deepEqual(list.title, { absolute: messages.authors.metaTitle }, locale);
      assert.equal(list.alternates?.canonical, `/${locale}/authors`);
      assert.deepEqual(list.alternates?.languages, alternatePaths("/authors"));
      assert.equal(list.robots, undefined, "indexable pages carry no robots directive");

      for (const author of DEMO_AUTHORS) {
        const meta = authorMetadata(locale, messages, author, true);
        const og = meta.openGraph as Record<string, unknown>;
        assert.equal(meta.alternates?.canonical, `/${locale}/authors/${author.slug}`);
        assert.deepEqual(meta.alternates?.languages, alternatePaths(`/authors/${author.slug}`));
        assert.equal(og.url, `${SITE.url}/${locale}/authors/${author.slug}`);
        const title = (meta.title as { absolute: string }).absolute;
        assert.ok(title.includes(pickLocalized(author.name, locale)), `${locale} ${author.slug}: the title names the author`);
        assert.ok(String(meta.description).includes(pickLocalized(author.name, locale)), `${locale} ${author.slug}: the description names the author`);
        assert.ok(!/\{\w+\}/.test(title + String(meta.description)), `${locale} ${author.slug}: no placeholder left`);
        assert.ok(!/[:：]$/.test(String(meta.description)), `${locale} ${author.slug}: no quote to show, so the sentence does not end on a colon`);
      }
    }
  });

  it("shows a quote of the author in the description, and never the generic sentence that many authors have", async () => {
    const generic = { ...DEMO_AUTHORS[0], description: { en: "Someone is a notable figure in Literature, remembered for a lasting influence." } };
    for (const locale of LOCALES) {
      const messages = await getMessages(locale);
      const view = presentQuote(DEMO_QUOTES[0], locale);
      const meta = authorMetadata(locale, messages, generic, true, { quote: view.text });
      const description = String(meta.description);
      assert.ok(description.includes(excerpt(view.text, 40).slice(0, 20)), `${locale}: the description holds words of the quote`);
      assert.ok(!description.includes("notable figure"), `${locale}: the generic sentence stays out of the description`);
      assert.ok(description.length <= 160, `${locale}: ${description.length} characters`);
    }
  });

  it("asks search engines to leave a page out until it is worth indexing, but lets them follow its links", async () => {
    const messages = await getMessages("en");
    for (const meta of [authorsMetadata("en", messages, false), authorMetadata("en", messages, DEMO_AUTHORS[0], false)]) {
      assert.deepEqual(meta.robots, { index: false, follow: true });
      assert.ok(meta.alternates?.canonical, "still has its canonical address");
    }
  });

  it("describes where an author sits, with names and addresses only", async () => {
    const messages = await getMessages("de");
    const list = authorsBreadcrumbJsonLd("de", messages) as { itemListElement: Array<{ item: string }> };
    assert.deepEqual(list.itemListElement.map((entry) => entry.item), [`${SITE.url}/de`, `${SITE.url}/de/authors`]);
    const one = authorsBreadcrumbJsonLd("de", messages, DEMO_AUTHORS[1]) as { "@type": string; itemListElement: Array<{ position: number; name: string; item: string }> };
    assert.equal(one["@type"], "BreadcrumbList");
    assert.deepEqual(one.itemListElement.map((entry) => entry.name), ["Quotes", messages.authors.title, "Konfuzius"]);
    assert.equal(one.itemListElement[2].item, `${SITE.url}/de/authors/confucius`);
  });
});
