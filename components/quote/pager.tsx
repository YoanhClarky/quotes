import { interpolate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { listPagePath, MAX_LIST_PAGE } from "@/lib/quotes/paging";
import type { PagePath } from "@/lib/site";

/**
 * Previous and next page of a list of quotes. These are plain links to real addresses
 * (`?page=2`), with `rel="prev"` and `rel="next"`, so a crawler walks the whole list the way a
 * visitor does: each quote is at most a few clicks from the first page. Nothing is drawn when the
 * list fits on one page. A list whose addresses carry more than the page number (a search keeps what was typed)
 * gives `hrefFor`.
 */
export function Pager({
  locale,
  page,
  number,
  hasMore,
  messages,
  hrefFor,
}: {
  locale: Locale;
  page: PagePath;
  number: number;
  hasMore: boolean;
  messages: Messages;
  hrefFor?: (number: number) => string;
}) {
  const href = hrefFor ?? ((target: number) => listPagePath(locale, page, target));
  // The last page a visitor can reach has no "next": the address after it would be served as page 1.
  const more = hasMore && number < MAX_LIST_PAGE;
  if (number <= 1 && !more) return null;
  const { pager } = messages;
  return (
    <nav aria-label={pager.label} className="mt-8 flex max-w-3xl items-center justify-between gap-4">
      {number > 1 ? (
        <a href={href(number - 1)} rel="prev" className="min-h-11 content-center underline underline-offset-4">
          {pager.previous}
        </a>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted">{interpolate(pager.current, { page: number.toLocaleString(locale) })}</span>
      {more ? (
        <a href={href(number + 1)} rel="next" className="min-h-11 content-center underline underline-offset-4">
          {pager.next}
        </a>
      ) : (
        <span />
      )}
    </nav>
  );
}
