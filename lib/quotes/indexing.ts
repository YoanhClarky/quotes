import type { Quote } from "./types.ts";

/**
 * How many real quotes a collection page (one author, one topic) needs before it is offered to
 * search engines. A page with a single quote repeats that quote's own page and adds nothing a
 * crawler can use, so it stays reachable, shareable and followed, but `noindex` and out of the
 * sitemap. It switches itself on with the second quote: nothing to flip by hand. Raise the number
 * to be stricter.
 */
export const MIN_QUOTES_TO_INDEX = 2;

/** Whether a collection holding this many real (non-demo) published quotes is worth indexing. */
export function worthIndexing(realQuoteCount: number): boolean {
  return realQuoteCount >= MIN_QUOTES_TO_INDEX;
}

/**
 * Whether one page of a list is worth indexing: later pages exist only because the collection is
 * large, so they always are; the first page counts the real quotes it shows.
 */
export function pageWorthIndexing(quotes: readonly Quote[], pageNumber: number): boolean {
  return pageNumber > 1 || worthIndexing(quotes.filter((quote) => !quote.isDemo).length);
}
