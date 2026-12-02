import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { holdsRealQuotes, loadTopics } from "@/lib/quotes/topics";
import { alternateUrls } from "@/lib/seo";
import { PAGE_PATHS, absoluteUrl, localePath, topicPath, type PagePath } from "@/lib/site";

/**
 * One entry per page and language, each listing all the languages of that page as alternates
 * (hreflang). No `lastModified`: a date that changes on every build tells crawlers nothing, and
 * they learn to ignore it. `/` is not listed, it only redirects. There are no quote pages yet, and
 * the demo quotes are not published content. The topic pages only join the list once they hold a
 * real quote: until then they carry `noindex` (see topicsMetadata) and have no place here.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const topics = await loadTopics();
  const topicsWorthIndexing = topics.filter((topic) => holdsRealQuotes(topic.quotes));
  const listed = new Set<PagePath>(topicsWorthIndexing.map((topic) => topicPath(topic.theme)));
  if (listed.size > 0) listed.add("/topics");

  return PAGE_PATHS.filter((page) => !page.startsWith("/topics") || listed.has(page)).flatMap((page) => {
    const languages = alternateUrls(page);
    return LOCALES.map((locale) => ({ url: absoluteUrl(localePath(locale, page)), alternates: { languages } }));
  });
}
