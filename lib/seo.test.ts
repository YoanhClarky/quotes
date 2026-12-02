import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES, LOCALE_INFO } from "./i18n/config.ts";
import { getMessages } from "./i18n/messages.ts";
import { QUOTE_THEMES } from "./quotes/types.ts";
import { OG_HEIGHT, OG_IMAGE_PATH, OG_WIDTH, alternatePaths, alternateUrls, createMetadata, creatorJsonLd, homeMetadata, topicMetadata, topicsBreadcrumbJsonLd, topicsMetadata, websiteJsonLd } from "./seo.ts";
import { DEFAULT_SITE_URL, PAGE_PATHS, SITE, absoluteUrl, isPagePath, localePath, resolveSiteUrl, topicPath } from "./site.ts";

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
  it("lists the home page, the visual creator, the topics and one page per topic, and refuses anything else", () => {
    assert.deepEqual([...PAGE_PATHS], ["", "/create", "/topics", ...QUOTE_THEMES.map((theme) => `/topics/${theme}`)]);
    assert.ok(isPagePath("") && isPagePath("/create") && isPagePath("/topics") && isPagePath("/topics/mind"));
    for (const bad of ["/", "create", "/Create", "/admin", "/create/", "/topics/", "/topics/nope", "/topics/Mind", "/topics/mind/x", null, undefined, 3]) {
      assert.ok(!isPagePath(bad), String(bad));
    }
    assert.equal(topicPath("mind"), "/topics/mind");
    assert.equal(localePath("fr", topicPath("ethics")), "/fr/topics/ethics");
    assert.equal(localePath("fr", "/create"), "/fr/create");
    assert.equal(localePath("fr"), "/fr");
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
        assert.ok(String(meta.description).includes(messages.topics.descriptions[theme]), `${locale} ${theme}: the description says what the topic is about`);
        assert.ok(!/\{\w+\}/.test(title + String(meta.description)), `${locale} ${theme}: no placeholder left`);
      }
    }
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
