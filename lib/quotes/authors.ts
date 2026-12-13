import { LIST_PAGE_SIZE } from "./paging.ts";
import { getQuoteRepository, type QuoteRepository } from "./repository.ts";
import { AUTHOR_SLUG_PATTERN, type Author, type Quote } from "./types.ts";

/** How many quotes one page of an author shows; the rest is on `?page=2` and after (see paging.ts). */
export const AUTHOR_PAGE_SIZE = LIST_PAGE_SIZE;

export interface AuthorPage {
  author: Author;
  /** The published quotes of this page of the author, in the order the repository returns them. */
  quotes: Quote[];
  /** Which page of the author's quotes this is, from 1. */
  page: number;
  /** Whether a page after this one exists. */
  hasMore: boolean;
}

/** All registered authors, grouped by category in the UI. Unlike loadAuthors, this includes authors with no quote yet. */
export async function loadAuthorCatalogue(repository: QuoteRepository = getQuoteRepository()): Promise<AuthorPage[]> {
  const authors = await repository.registeredAuthors();
  return Promise.all(
    authors.map(async (author) => {
      const { items, hasMore } = await repository.list({ author: author.slug, limit: AUTHOR_PAGE_SIZE, page: 1 });
      return { author, quotes: items, page: 1, hasMore };
    }),
  );
}

/**
 * Whether the site has an author with this slug. It is synchronous because the address check in
 * the proxy and in `isPagePath` is: with a database it becomes a lookup the proxy awaits (Next.js
 * allows that), and this is the one function to change. A slug that is not exactly a registered
 * one (other case, extra path, encoded characters) is not known.
 */
export function isValidAuthorSlug(slug: string): boolean {
  return AUTHOR_SLUG_PATTERN.test(slug);
}

export async function loadAuthor(slug: string, repository: QuoteRepository = getQuoteRepository(), page = 1): Promise<AuthorPage | null> {
  const author = await repository.findAuthor(slug);
  if (author === null) return null;
  const { items, hasMore } = await repository.list({ author: slug, limit: AUTHOR_PAGE_SIZE, page });
  return { author, quotes: items, page, hasMore };
}

/** The authors who have at least one published quote, with those quotes. An author with none is not listed. */
export async function loadAuthors(repository: QuoteRepository = getQuoteRepository()): Promise<AuthorPage[]> {
  const authors = await repository.authors();
  const pages = await Promise.all(authors.map((author) => loadAuthor(author.slug, repository)));
  return pages.filter((page): page is AuthorPage => page !== null && page.quotes.length > 0);
}
