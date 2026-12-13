import type { Metadata } from "next";

import { portraitCreditName, portraitSameAs, portraitUrl, type Portrait } from "./authors/portraits.ts";
import { LOCALES, LOCALE_INFO, type Locale } from "./i18n/config.ts";
import { interpolate, wrapQuote } from "./i18n/format.ts";
import type { Messages } from "./i18n/messages.ts";
import { worthIndexing } from "./quotes/indexing.ts";
import { LIST_PAGE_SIZE, listPagePath } from "./quotes/paging.ts";
import type { QuoteView } from "./quotes/present.ts";
import type { CatalogueIndex } from "./quotes/repository.ts";
import type { Author, Quote, QuoteTheme, Theme } from "./quotes/types.ts";
import { isCharacterCategory, pickLocalized } from "./quotes/types.ts";
import { SITE, absoluteUrl, authorPath, localePath, quotePath, topicPath, type PagePath } from "./site.ts";

/** Size of the share image, which `app/opengraph-image.tsx` draws. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_IMAGE_PATH = "/opengraph-image";

/** The language shown to a visitor whose language the site does not have. */
export const X_DEFAULT_LOCALE: Locale = "en";

/**
 * `hreflang` value to page path, for every language, plus `x-default`. Paths are relative to the
 * site origin. The page of a list that is not the first (`?page=2`) has its own set: page 2 in
 * French is the alternate of page 2 in English, never of page 1.
 */
export function alternatePaths(page: PagePath = "", pageNumber = 1): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const locale of LOCALES) paths[LOCALE_INFO[locale].htmlLang] = listPagePath(locale, page, pageNumber);
  paths["x-default"] = listPagePath(X_DEFAULT_LOCALE, page, pageNumber);
  return paths;
}

/** The same alternates as absolute URLs, as the sitemap wants them. */
export function alternateUrls(page: PagePath = ""): Record<string, string> {
  return Object.fromEntries(Object.entries(alternatePaths(page)).map(([lang, path]) => [lang, absoluteUrl(path)]));
}

/**
 * A title for page `number` of a list: "Seneca: quotes and sayings (page 2)". The first page keeps
 * the plain title, so a page and its second page never share one.
 */
export function pagedTitle(messages: Messages, title: string, number: number): string {
  return number > 1 ? interpolate(messages.pager.titleSuffix, { title, page: number }) : title;
}

/**
 * A short piece of a text for a title or a description: the whole text when it fits, else a cut at
 * the last word break (when one is near enough) with an ellipsis. Counts characters, not UTF-16
 * units, so Chinese and emoji are not cut in half; Chinese has no spaces, so it is cut at the limit.
 */
export function excerpt(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const characters = [...clean];
  if (characters.length <= max) return clean;
  const cut = characters.slice(0, Math.max(1, max - 1)).join("");
  const space = cut.lastIndexOf(" ");
  const base = space > cut.length * 0.6 ? cut.slice(0, space) : cut;
  return `${base.replace(/[\s,;:.-]+$/u, "")}…`;
}

/** What a description may hold of a quote once the rest of its sentence is written: the room that remains, between 40 and 120 characters. */
function roomForQuote(template: string, values: Record<string, string | number>, budget: number): number {
  const rest = [...interpolate(template, { ...values, quote: "" })].length;
  return Math.min(120, Math.max(40, budget - rest - 2));
}

/**
 * A page's metadata, complete: in Next.js a page's `openGraph` replaces the layout's rather than
 * merging with it, so every field is set here, in one place, for every page. A page that is not
 * `indexable` stays reachable and shareable but asks search engines to leave it out; links on it
 * are still followed. Page 2 and after of a list (`pageNumber`) are pages of their own: each is its
 * own canonical, with its own set of alternates.
 */
export function pageMetadata(locale: Locale, page: PagePath, text: { title: string; description: string }, indexable = true, pageNumber = 1): Metadata {
  const info = LOCALE_INFO[locale];
  const { title, description } = text;
  const path = listPagePath(locale, page, pageNumber);
  const url = absoluteUrl(path);
  const image = { url: absoluteUrl(OG_IMAGE_PATH), width: OG_WIDTH, height: OG_HEIGHT, alt: SITE.name };

  return {
    title: { absolute: title },
    description,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: { canonical: path, languages: alternatePaths(page, pageNumber) },
    openGraph: {
      type: "website",
      siteName: SITE.name,
      locale: info.ogLocale,
      alternateLocale: LOCALES.filter((other) => other !== locale).map((other) => LOCALE_INFO[other].ogLocale),
      url,
      title,
      description,
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export function homeMetadata(locale: Locale, messages: Messages): Metadata {
  return pageMetadata(locale, "", messages.meta);
}

export function createMetadata(locale: Locale, messages: Messages): Metadata {
  return pageMetadata(locale, "/create", { title: messages.create.metaTitle, description: messages.create.metaDescription });
}

/** The complete quotes page, page `pageNumber` of it. It stays out of search while it only lists demo quotes. */
export function quotesMetadata(locale: Locale, messages: Messages, indexable: boolean, pageNumber = 1): Metadata {
  return pageMetadata(
    locale,
    "/quotes",
    { title: pagedTitle(messages, messages.quotes.metaTitle, pageNumber), description: messages.quotes.metaDescription },
    indexable,
    pageNumber,
  );
}

/** Where the quotes page sits: Quotes, then Citations. */
export function quotesBreadcrumbJsonLd(locale: Locale, messages: Messages): Record<string, unknown> {
  return breadcrumbJsonLd(locale, [{ name: messages.quotes.title, path: localePath(locale, "/quotes") }]);
}

/**
 * The search page. It is never offered to search engines: what it shows depends on what was typed, and a page of
 * results for a made-up word is not something to index. `query` is what was searched for, when something was.
 */
export function searchMetadata(locale: Locale, messages: Messages, query: string | null): Metadata {
  const title = query === null ? messages.search.title : interpolate(messages.search.metaTitle, { query });
  return pageMetadata(locale, "/search", { title, description: messages.search.lead }, false);
}

/** The topics page. `indexable` stays false until at least one real quote is published. */
export function topicsMetadata(locale: Locale, messages: Messages, indexable: boolean): Metadata {
  return pageMetadata(locale, "/topics", { title: messages.topics.metaTitle, description: messages.topics.metaDescription }, indexable);
}

/** What the page of a list says of itself beyond its name: a quote of it, as shown in the page's language, and which page of the list it is. */
export interface ListPageSample {
  /** The first quote of the page, as the visitor reads it. Left out, the description stops before the quote. */
  quote?: string;
  /** From 1. Page 2 and after get their own title. */
  pageNumber?: number;
}

/** A description ending on a quote taken from the page: the sentence is written for the language, the quote is the room left. */
function describeWithQuote(template: string, values: Record<string, string>, locale: Locale, quote: string | undefined): string {
  if (quote === undefined || quote.trim() === "") {
    // Without a quote the sentence would end on a colon: drop it.
    return interpolate(template, { ...values, quote: "" }).replace(/\s*[:：]\s*$/u, "").trim();
  }
  const room = roomForQuote(template, values, 160);
  return interpolate(template, { ...values, quote: wrapQuote(excerpt(quote, room), locale) }).trim();
}

/**
 * The page of one topic: its name and, in the description, a quote from the page itself, so that no
 * two topics share a description and a search result shows words of the topic, not a template.
 */
export function topicMetadata(locale: Locale, messages: Messages, theme: QuoteTheme, indexable: boolean, registered?: Theme, sample: ListPageSample = {}): Metadata {
  const themes: Record<string, string> = messages.themes;
  const topic = registered ? pickLocalized(registered.name, locale) : themes[theme] ?? theme;
  const pageNumber = sample.pageNumber ?? 1;
  return pageMetadata(
    locale,
    topicPath(theme),
    {
      title: pagedTitle(messages, interpolate(messages.topics.themeMetaTitle, { topic }), pageNumber),
      description: describeWithQuote(messages.topics.themeMetaDescription, { topic }, locale, sample.quote),
    },
    indexable,
    pageNumber,
  );
}

/** A trail of pages, as a BreadcrumbList. Only names and addresses, nothing about the quotes, which may be demo content. */
function breadcrumbJsonLd(locale: Locale, trail: Array<{ name: string; path: string }>): Record<string, unknown> {
  const items = [{ name: SITE.name, path: localePath(locale) }, ...trail];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, item: absoluteUrl(item.path) })),
  };
}

/** Where the topics page, or one topic, sits: Quotes, Topics, then the topic. */
export function topicsBreadcrumbJsonLd(locale: Locale, messages: Messages, theme?: QuoteTheme, registered?: Theme): Record<string, unknown> {
  const themes: Record<string, string> = messages.themes;
  return breadcrumbJsonLd(locale, [
    { name: messages.topics.title, path: localePath(locale, "/topics") },
    ...(theme ? [{ name: registered ? pickLocalized(registered.name, locale) : themes[theme] ?? theme, path: localePath(locale, topicPath(theme)) }] : []),
  ]);
}

/** The authors page. `indexable` is false while the authors only have demo quotes (see holdsRealQuotes). */
export function authorsMetadata(locale: Locale, messages: Messages, indexable: boolean): Metadata {
  return pageMetadata(locale, "/authors", { title: messages.authors.metaTitle, description: messages.authors.metaDescription }, indexable);
}

/**
 * The page of one author: their name and, in the description, a quote of theirs from the page. The
 * author's own one-line description is not used here: for many authors it is a generic sentence
 * ("is a notable figure in..."), the same on dozens of pages, while a quote is theirs alone.
 */
export function authorMetadata(locale: Locale, messages: Messages, author: Author, indexable: boolean, sample: ListPageSample = {}): Metadata {
  const name = pickLocalized(author.name, locale);
  const pageNumber = sample.pageNumber ?? 1;
  return pageMetadata(
    locale,
    authorPath(author.slug),
    {
      title: pagedTitle(messages, interpolate(messages.authors.authorMetaTitle, { author: name }), pageNumber),
      description: describeWithQuote(messages.authors.authorMetaDescription, { author: name }, locale, sample.quote),
    },
    indexable,
    pageNumber,
  );
}

/**
 * The page of one quote. The title is the author and the start of the quote, the description the quote
 * itself as far as it fits, so the words people search for are where a search result shows them.
 * `indexable` is false for demo content only.
 */
export function quoteMetadata(locale: Locale, messages: Messages, view: QuoteView, indexable: boolean): Metadata {
  const { metaTitle, metaDescription } = messages.quotePage;
  const titleRoom = Math.max(20, 60 - [...interpolate(metaTitle, { author: view.author, quote: "" })].length - 2);
  const title = interpolate(metaTitle, { author: view.author, quote: wrapQuote(excerpt(view.text, titleRoom), locale) });
  const room = roomForQuote(metaDescription, { author: view.author }, 160);
  const description = interpolate(metaDescription, { author: view.author, quote: wrapQuote(excerpt(view.text, room), locale) });
  return pageMetadata(locale, quotePath(view.id), { title, description }, indexable);
}

/** Where the authors page, or one author, sits: Quotes, Authors, then the author. */
export function authorsBreadcrumbJsonLd(locale: Locale, messages: Messages, author?: Author): Record<string, unknown> {
  return breadcrumbJsonLd(locale, [
    { name: messages.authors.title, path: localePath(locale, "/authors") },
    ...(author ? [{ name: pickLocalized(author.name, locale), path: localePath(locale, authorPath(author.slug)) }] : []),
  ]);
}

/** Where one quote sits: Quotes, its author, then the quote itself (named by the start of its text). */
export function quoteBreadcrumbJsonLd(locale: Locale, messages: Messages, view: QuoteView): Record<string, unknown> {
  return breadcrumbJsonLd(locale, [
    { name: messages.quotes.title, path: localePath(locale, "/quotes") },
    { name: view.author, path: localePath(locale, authorPath(view.authorSlug)) },
    { name: excerpt(view.text, 50), path: localePath(locale, quotePath(view.id)) },
  ]);
}

/**
 * What a portrait adds to the description of a person: the picture (with its credit and licence page when it has them) and the
 * Wikipedia and Wikidata pages, which tell a search engine which person this is. Nothing for an author without a portrait.
 */
export function personDetails(portrait: Portrait | null | undefined): Record<string, unknown> {
  if (portrait === null || portrait === undefined) return {};
  const url = portraitUrl(portrait);
  const credit = portraitCreditName(portrait);
  return {
    image: {
      "@type": "ImageObject",
      url,
      contentUrl: url,
      width: portrait.width,
      height: portrait.height,
      ...(credit ? { creditText: credit } : {}),
      ...(portrait.licence.url ? { license: portrait.licence.url } : {}),
      acquireLicensePage: portrait.page,
    },
    sameAs: portraitSameAs(portrait),
  };
}

/**
 * Structured data for the page of one quote: a schema.org `Quotation`. The words are those the
 * visitor reads, in the language they are written in (`inLanguage`); the author is a `Person`, or,
 * for a character of fiction or myth, the one the line is `spokenByCharacter` by, because naming a
 * novel's character as its creator would be false. Demo quotes never get any (the page is noindex).
 */
export function quoteJsonLd(locale: Locale, quote: Quote, view: QuoteView, topic: { name: string; path: string }, portrait?: Portrait | null): Record<string, unknown> {
  const url = absoluteUrl(localePath(locale, quotePath(quote.id)));
  const person = { "@type": "Person", name: view.author, url: absoluteUrl(localePath(locale, authorPath(quote.author.slug))), ...personDetails(portrait) };
  const sourceTitle = quote.source ? pickLocalized(quote.source.title, locale) : null;
  return {
    "@context": "https://schema.org",
    "@type": "Quotation",
    "@id": `${url}#quotation`,
    url,
    mainEntityOfPage: url,
    text: view.text,
    inLanguage: view.textLang,
    ...(isCharacterCategory(quote.author.category) ? { spokenByCharacter: person } : { creator: person }),
    ...(sourceTitle ? { isBasedOn: { "@type": "CreativeWork", name: sourceTitle } } : {}),
    about: { "@type": "Thing", name: topic.name, url: absoluteUrl(topic.path) },
    datePublished: quote.addedAt,
    isAccessibleForFree: true,
    isPartOf: { "@type": "WebSite", name: SITE.name, url: absoluteUrl(localePath(locale)) },
  };
}

/**
 * Structured data for a page that lists quotes (the quotes, one author, one topic): a
 * `CollectionPage` whose `ItemList` points at the page of each quote it shows, so the list is
 * a map a crawler can follow and not only text. `number` is the page of the list, from 1.
 */
export function collectionJsonLd(
  locale: Locale,
  input: { page: PagePath; number: number; name: string; description: string; quoteIds: readonly string[]; about?: Record<string, unknown> },
): Record<string, unknown> {
  const first = (input.number - 1) * LIST_PAGE_SIZE;
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: absoluteUrl(listPagePath(locale, input.page, input.number)),
    inLanguage: LOCALE_INFO[locale].htmlLang,
    isPartOf: { "@type": "WebSite", name: SITE.name, url: absoluteUrl(localePath(locale)) },
    ...(input.about ? { about: input.about } : {}),
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: input.quoteIds.length,
      itemListElement: input.quoteIds.map((id, index) => ({
        "@type": "ListItem",
        position: first + index + 1,
        url: absoluteUrl(localePath(locale, quotePath(id))),
      })),
    },
  };
}

/** What an author page is about: the person, or, for a character, a thing (a character is not a person to a search engine). */
export function authorAbout(locale: Locale, author: Author, portrait?: Portrait | null): Record<string, unknown> {
  const isCharacter = isCharacterCategory(author.category);
  return {
    "@type": isCharacter ? "Thing" : "Person",
    name: pickLocalized(author.name, locale),
    url: absoluteUrl(localePath(locale, authorPath(author.slug))),
    // A character has no portrait to show, and is not a person to be linked to a Wikipedia page of one.
    ...(isCharacter ? {} : personDetails(portrait)),
  };
}

export interface SitemapPage {
  page: PagePath;
  /** The day the page last gained something, "YYYY-MM-DD", when the data says so. Pages that are not made of quotes have none. */
  lastModified?: string;
}

/**
 * Most URLs one sitemap file may hold. The newest quotes are kept first when a catalogue outgrows
 * it (see sitemapPages): split into several sitemaps before that happens.
 */
export const SITEMAP_URL_LIMIT = 50_000;

const newest = (dates: readonly string[]): string | undefined => dates.reduce<string | undefined>((best, date) => (best === undefined || date > best ? date : best), undefined);

/**
 * The pages the sitemap offers, from what the catalogue holds. A page is offered when it is worth
 * indexing (see worthIndexing): every real quote, the authors and topics with enough of them, and the
 * lists that lead to them. A date is given only where the data has one: the day a quote was added, the
 * day an author or a topic last gained one. The home page and the creator have none, which is better than
 * a date that changes with every build. Each page is one URL per language, so the quotes are cut back,
 * oldest first, to stay inside SITEMAP_URL_LIMIT.
 */
export function sitemapPages(index: CatalogueIndex): SitemapPage[] {
  const topics = index.themes.filter((theme) => worthIndexing(theme.quoteCount));
  const authors = index.authors.filter((author) => worthIndexing(author.quoteCount));
  const pages: SitemapPage[] = [{ page: "" }, { page: "/create" }];

  if (index.quotes.length > 0) pages.push({ page: "/quotes", lastModified: newest(index.quotes.map((quote) => quote.addedAt)) });
  if (topics.length > 0) pages.push({ page: "/topics", lastModified: newest(topics.map((topic) => topic.lastAdded)) });
  for (const topic of topics) pages.push({ page: topicPath(topic.slug), lastModified: topic.lastAdded });
  if (authors.length > 0) pages.push({ page: "/authors", lastModified: newest(authors.map((author) => author.lastAdded)) });
  for (const author of authors) pages.push({ page: authorPath(author.slug), lastModified: author.lastAdded });

  const room = Math.max(0, Math.floor(SITEMAP_URL_LIMIT / LOCALES.length) - pages.length);
  const quotes = [...index.quotes].sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : a.id.localeCompare(b.id))).slice(0, room);
  for (const quote of quotes) pages.push({ page: quotePath(quote.id), lastModified: quote.addedAt });
  return pages;
}

/**
 * Structured data for the home page. Deliberately small: no search action (Google no longer shows a search box
 * in its results, so there is nothing to gain) and nothing about the demo quotes, which are not published content.
 */
export function websiteJsonLd(locale: Locale, messages: Messages): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: absoluteUrl(localePath(locale)),
    description: messages.meta.description,
    inLanguage: LOCALE_INFO[locale].htmlLang,
    publisher: { "@type": "Organization", name: SITE.parent.name, url: SITE.parent.url },
  };
}

/** Structured data for the visual creator: a free web application that works in the browser. */
export function creatorJsonLd(locale: Locale, messages: Messages): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: `${SITE.name}: ${messages.create.title}`,
    url: absoluteUrl(localePath(locale, "/create")),
    description: messages.create.metaDescription,
    inLanguage: LOCALE_INFO[locale].htmlLang,
    applicationCategory: "MultimediaApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    publisher: { "@type": "Organization", name: SITE.parent.name, url: SITE.parent.url },
  };
}
