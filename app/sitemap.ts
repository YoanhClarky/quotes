import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { alternateUrls, sitemapPages } from "@/lib/seo";
import { absoluteUrl, localePath } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * One entry per page and language, each listing all the languages of that page as alternates
 * (hreflang). What is offered, and why, is decided in `sitemapPages` (lib/seo.ts): every real quote,
 * the authors and topics that hold enough of them, and the lists that lead to them. `lastModified`
 * is the day the data says (a quote's day of addition, an author's or a topic's newest quote) and
 * is left out where the data has none: a date that changes on every build tells crawlers nothing,
 * and they learn to ignore it. `/` is not listed, it only redirects. The demo quotes are not
 * published content and have no place here.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const index = await getQuoteRepository().catalogueIndex();
  return sitemapPages(index).flatMap(({ page, lastModified }) => {
    const languages = alternateUrls(page);
    return LOCALES.map((locale) => ({
      url: absoluteUrl(localePath(locale, page)),
      ...(lastModified ? { lastModified } : {}),
      alternates: { languages },
    }));
  });
}
