import { getQuoteRepository, type QuoteRepository } from "./repository.ts";
import { QUOTE_THEMES, type Quote, type QuoteTheme } from "./types.ts";

/**
 * How many quotes a topic page shows. There is no paging yet: with two demo quotes there is nothing
 * to page. When a topic outgrows this, add `?page=` the way the API does (capped, see
 * lib/security/validate.ts) rather than raising the number.
 */
export const TOPIC_PAGE_SIZE = 50;

export interface Topic {
  theme: QuoteTheme;
  /** The published quotes of the topic, in the order the repository returns them. */
  quotes: Quote[];
}

export async function loadTopic(theme: QuoteTheme, repository: QuoteRepository = getQuoteRepository()): Promise<Topic> {
  const { items } = await repository.list({ theme, limit: TOPIC_PAGE_SIZE, page: 1 });
  return { theme, quotes: items };
}

/** The topics that hold at least one published quote, in the order of QUOTE_THEMES. An empty topic is not listed. */
export async function loadTopics(repository: QuoteRepository = getQuoteRepository()): Promise<Topic[]> {
  const topics = await Promise.all(QUOTE_THEMES.map((theme) => loadTopic(theme, repository)));
  return topics.filter((topic) => topic.quotes.length > 0);
}

/**
 * Whether a page of quotes is worth a place in search results. Sample content alone is thin, so
 * the pages that only hold demo quotes are kept out of the index (and the sitemap) and come in by
 * themselves as soon as one real quote is published.
 */
export function holdsRealQuotes(quotes: readonly Quote[]): boolean {
  return quotes.some((quote) => !quote.isDemo);
}
