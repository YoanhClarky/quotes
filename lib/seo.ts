import type { Metadata } from "next";

import { LOCALES, LOCALE_INFO, type Locale } from "./i18n/config.ts";
import { interpolate } from "./i18n/format.ts";
import type { Messages } from "./i18n/messages.ts";
import type { Author, QuoteTheme, Theme } from "./quotes/types.ts";
import { pickLocalized } from "./quotes/types.ts";
import { SITE, absoluteUrl, authorPath, localePath, topicPath, type PagePath } from "./site.ts";

/** Size of the share image, which `app/opengraph-image.tsx` draws. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_IMAGE_PATH = "/opengraph-image";

/** The language shown to a visitor whose language the site does not have. */
export const X_DEFAULT_LOCALE: Locale = "en";

/** `hreflang` value to page path, for every language, plus `x-default`. Paths are relative to the site origin. */
export function alternatePaths(page: PagePath = ""): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const locale of LOCALES) paths[LOCALE_INFO[locale].htmlLang] = localePath(locale, page);
  paths["x-default"] = localePath(X_DEFAULT_LOCALE, page);
  return paths;
}

/** The same alternates as absolute URLs, as the sitemap wants them. */
export function alternateUrls(page: PagePath = ""): Record<string, string> {
  return Object.fromEntries(Object.entries(alternatePaths(page)).map(([lang, path]) => [lang, absoluteUrl(path)]));
}

/**
 * A page's metadata, complete: in Next.js a page's `openGraph` replaces the layout's rather than
 * merging with it, so every field is set here, in one place, for every page. A page that is not
 * `indexable` stays reachable and shareable but asks search engines to leave it out; links on it
 * are still followed.
 */
export function pageMetadata(locale: Locale, page: PagePath, text: { title: string; description: string }, indexable = true): Metadata {
  const info = LOCALE_INFO[locale];
  const { title, description } = text;
  const url = absoluteUrl(localePath(locale, page));
  const image = { url: absoluteUrl(OG_IMAGE_PATH), width: OG_WIDTH, height: OG_HEIGHT, alt: SITE.name };

  return {
    title: { absolute: title },
    description,
    ...(indexable ? {} : { robots: { index: false, follow: true } }),
    alternates: { canonical: localePath(locale, page), languages: alternatePaths(page) },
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

/** The complete quotes page. It stays out of search while it only lists demo quotes. */
export function quotesMetadata(locale: Locale, messages: Messages, indexable: boolean): Metadata {
  return pageMetadata(locale, "/quotes", { title: messages.quotes.metaTitle, description: messages.quotes.metaDescription }, indexable);
}

/** Where the quotes page sits: Quotes, then Citations. */
export function quotesBreadcrumbJsonLd(locale: Locale, messages: Messages): Record<string, unknown> {
  return breadcrumbJsonLd(locale, [{ name: messages.quotes.title, path: localePath(locale, "/quotes") }]);
}

/** The topics page. `indexable` stays false until at least one real quote is published. */
export function topicsMetadata(locale: Locale, messages: Messages, indexable: boolean): Metadata {
  return pageMetadata(locale, "/topics", { title: messages.topics.metaTitle, description: messages.topics.metaDescription }, indexable);
}

/** The page of one topic: its name and its one-line description, in the page's language. */
export function topicMetadata(locale: Locale, messages: Messages, theme: QuoteTheme, indexable: boolean, registered?: Theme): Metadata {
  const themes: Record<string, string> = messages.themes;
  const descriptions: Record<string, string> = messages.topics.descriptions;
  const topic = registered ? pickLocalized(registered.name, locale) : themes[theme] ?? theme;
  const description = registered ? pickLocalized(registered.description, locale) : descriptions[theme] ?? "";
  const values = { topic, description };
  return pageMetadata(
    locale,
    topicPath(theme),
    { title: interpolate(messages.topics.themeMetaTitle, values), description: interpolate(messages.topics.themeMetaDescription, values) },
    indexable,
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

/** The page of one author: their name and the sentence that says who they were, in the page's language. */
export function authorMetadata(locale: Locale, messages: Messages, author: Author, indexable: boolean): Metadata {
  const values = { author: pickLocalized(author.name, locale), description: pickLocalized(author.description, locale) };
  return pageMetadata(
    locale,
    authorPath(author.slug),
    { title: interpolate(messages.authors.authorMetaTitle, values), description: interpolate(messages.authors.authorMetaDescription, values) },
    indexable,
  );
}

/** Where the authors page, or one author, sits: Quotes, Authors, then the author. */
export function authorsBreadcrumbJsonLd(locale: Locale, messages: Messages, author?: Author): Record<string, unknown> {
  return breadcrumbJsonLd(locale, [
    { name: messages.authors.title, path: localePath(locale, "/authors") },
    ...(author ? [{ name: pickLocalized(author.name, locale), path: localePath(locale, authorPath(author.slug)) }] : []),
  ]);
}

/**
 * Structured data for the home page. Deliberately small: no search action (search is not
 * connected) and nothing about the demo quotes, which are not published content.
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
