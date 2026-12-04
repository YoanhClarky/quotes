import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { loadTopics } from "@/lib/quotes/topics";
import { alternateUrls } from "@/lib/seo";
import { absoluteUrl, authorPath, localePath, topicPath, type PagePath } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * One entry per page and language, each listing all the languages of that page as alternates
 * (hreflang). No `lastModified`: a date that changes on every build tells crawlers nothing, and
 * they learn to ignore it. `/` is not listed, it only redirects. There are no quote pages yet, and
 * the demo quotes are not published content. The topic and author pages only join the list once
 * they hold a real quote: until then they carry `noindex` (see topicsMetadata, authorsMetadata)
 * and have no place here.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const repository = getQuoteRepository();
  const [topics, authors, stats] = await Promise.all([
    loadTopics(),
    repository.realAuthors(),
    repository.catalogueStats(),
  ]);
  const realTopics = topics.filter((topic) => topic.hasRealQuotes);

  const listed = new Set<PagePath>(["", "/create"]);
  if (stats.realQuotes > 0) listed.add("/quotes");
  for (const topic of realTopics) listed.add(topicPath(topic.slug));
  if (realTopics.length > 0) listed.add("/topics");
  for (const author of authors) listed.add(authorPath(author.slug));
  if (authors.length > 0) listed.add("/authors");

  return [...listed].flatMap((page) => {
    const languages = alternateUrls(page);
    return LOCALES.map((locale) => ({ url: absoluteUrl(localePath(locale, page)), alternates: { languages } }));
  });
}
