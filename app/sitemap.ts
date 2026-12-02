import type { MetadataRoute } from "next";

import { LOCALES } from "@/lib/i18n/config";
import { loadAuthors } from "@/lib/quotes/authors";
import { holdsRealQuotes, loadTopics } from "@/lib/quotes/topics";
import { alternateUrls } from "@/lib/seo";
import { absoluteUrl, authorPath, localePath, topicPath, type PagePath } from "@/lib/site";

/**
 * One entry per page and language, each listing all the languages of that page as alternates
 * (hreflang). No `lastModified`: a date that changes on every build tells crawlers nothing, and
 * they learn to ignore it. `/` is not listed, it only redirects. There are no quote pages yet, and
 * the demo quotes are not published content. The topic and author pages only join the list once
 * they hold a real quote: until then they carry `noindex` (see topicsMetadata, authorsMetadata)
 * and have no place here.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const topics = (await loadTopics()).filter((topic) => holdsRealQuotes(topic.quotes));
  const authors = (await loadAuthors()).filter((page) => holdsRealQuotes(page.quotes));

  const listed = new Set<PagePath>(["", "/create"]);
  for (const topic of topics) listed.add(topicPath(topic.theme));
  if (topics.length > 0) listed.add("/topics");
  for (const { author } of authors) listed.add(authorPath(author.slug));
  if (authors.length > 0) listed.add("/authors");

  return [...listed].flatMap((page) => {
    const languages = alternateUrls(page);
    return LOCALES.map((locale) => ({ url: absoluteUrl(localePath(locale, page)), alternates: { languages } }));
  });
}
