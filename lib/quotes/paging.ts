import type { Locale } from "../i18n/config.ts";
import { localePath, type PagePath } from "../site.ts";

/** How many quotes a list page (the quotes, one author, one topic) shows. */
export const LIST_PAGE_SIZE = 50;

/**
 * How deep a visitor can page in a list. 200 pages of 50 reach 10,000 quotes, which is the whole
 * library for a long while; the cap keeps a made-up `?page=999` from asking the database for a huge
 * offset. A list that outgrows it still has every quote on its own page, in the sitemap.
 */
export const MAX_LIST_PAGE = 200;

/**
 * The page number a query string asks for. Anything that is not a plain whole number from 1 to
 * MAX_LIST_PAGE (`abc`, `0`, `-3`, `2.5`, `1e3`, a repeated parameter) is the first page: the
 * address is then served as page 1, with page 1 as its canonical address.
 */
export function parsePageParam(raw: string | string[] | undefined): number {
  if (typeof raw !== "string" || !/^[1-9][0-9]{0,2}$/.test(raw)) return 1;
  const page = Number(raw);
  return page <= MAX_LIST_PAGE ? page : 1;
}

/** The address of a page of a list: page 1 has no query string, so it is the list's own address. */
export function listPagePath(locale: Locale, page: PagePath, number: number): string {
  return number <= 1 ? localePath(locale, page) : `${localePath(locale, page)}?page=${number}`;
}
