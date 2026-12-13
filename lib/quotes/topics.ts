import { LIST_PAGE_SIZE } from "./paging.ts";
import { getQuoteRepository, type QuoteRepository, type ThemeCatalogueEntry } from "./repository.ts";
import { LOCALE_INFO, type Locale } from "../i18n/config.ts";
import { pickLocalized, type LocalizedText, type Quote, type QuoteTheme, type ThemeCategory } from "./types.ts";

/** How many quotes one page of a topic shows; the rest is on `?page=2` and after (see paging.ts). */
export const TOPIC_PAGE_SIZE = LIST_PAGE_SIZE;
export const TOPIC_CATALOGUE_PAGE_SIZE = 48;

export interface Topic {
  theme: QuoteTheme;
  name: LocalizedText;
  description: LocalizedText;
  category: ThemeCategory;
  /** The published quotes of this page of the topic, in the order the repository returns them. */
  quotes: Quote[];
  /** Which page of the topic's quotes this is, from 1. */
  page: number;
  /** Whether a page after this one exists. */
  hasMore: boolean;
}

export async function loadTopic(theme: QuoteTheme, repository: QuoteRepository = getQuoteRepository(), page = 1): Promise<Topic | null> {
  const registered = await repository.findTheme(theme);
  if (registered === null) return null;
  const { items, hasMore } = await repository.list({ theme, limit: TOPIC_PAGE_SIZE, page });
  return { theme, name: registered.name, description: registered.description, category: registered.category, quotes: items, page, hasMore };
}

/** All registered topics and their publication state, loaded with one catalogue query. */
export async function loadTopics(repository: QuoteRepository = getQuoteRepository()): Promise<ThemeCatalogueEntry[]> {
  return repository.themeCatalogue();
}

export function filterTopics(
  topics: ThemeCatalogueEntry[],
  search: string,
  category: ThemeCategory | undefined,
  locale: Locale,
  categoryNames: Record<ThemeCategory, string>,
): ThemeCatalogueEntry[] {
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(LOCALE_INFO[locale].intl);
  const searchKey = normalize(search.trim());

  return topics
    .filter((topic) => {
      if (category && topic.category !== category) return false;
      if (!searchKey) return true;
      const searchable = [
        pickLocalized(topic.name, locale),
        topic.name.en,
        pickLocalized(topic.description, locale),
        topic.description.en,
        categoryNames[topic.category],
      ].join(" ");
      return normalize(searchable).includes(searchKey);
    })
    .sort((left, right) => pickLocalized(left.name, locale).localeCompare(pickLocalized(right.name, locale), LOCALE_INFO[locale].intl));
}

/**
 * Whether a page of quotes is worth a place in search results. Empty or demo-only pages stay out
 * of the index and sitemap until one real quote is published.
 */
export function holdsRealQuotes(quotes: readonly Quote[]): boolean {
  return quotes.some((quote) => !quote.isDemo);
}
