import type { Metadata } from "next";

import { LOCALES, LOCALE_INFO, type Locale } from "./i18n/config.ts";
import type { Messages } from "./i18n/messages.ts";
import { SITE, absoluteUrl, localePath } from "./site.ts";

/** Size of the share image, which `app/opengraph-image.tsx` draws. */
export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_IMAGE_PATH = "/opengraph-image";

/** The language shown to a visitor whose language the site does not have. */
export const X_DEFAULT_LOCALE: Locale = "en";

/** `hreflang` value to page path, for every language, plus `x-default`. Paths are relative to the site origin. */
export function alternatePaths(): Record<string, string> {
  const paths: Record<string, string> = {};
  for (const locale of LOCALES) paths[LOCALE_INFO[locale].htmlLang] = localePath(locale);
  paths["x-default"] = localePath(X_DEFAULT_LOCALE);
  return paths;
}

/** The same alternates as absolute URLs, as the sitemap wants them. */
export function alternateUrls(): Record<string, string> {
  return Object.fromEntries(Object.entries(alternatePaths()).map(([lang, path]) => [lang, absoluteUrl(path)]));
}

/**
 * The home page's metadata, complete: in Next.js a page's `openGraph` replaces the layout's rather
 * than merging with it, so every field is set here, in one place.
 */
export function homeMetadata(locale: Locale, messages: Messages): Metadata {
  const info = LOCALE_INFO[locale];
  const { title, description } = messages.meta;
  const url = absoluteUrl(localePath(locale));
  const image = { url: absoluteUrl(OG_IMAGE_PATH), width: OG_WIDTH, height: OG_HEIGHT, alt: SITE.name };

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: localePath(locale), languages: alternatePaths() },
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
