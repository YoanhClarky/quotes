import { SearchIcon } from "@/components/site/icons";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { MAX_QUERY_LENGTH } from "@/lib/quotes/search";
import { localePath } from "@/lib/site";

/**
 * The search box: a plain GET form that opens the search page, so it works without JavaScript and a search has an address
 * that can be shared. The home page and the search page use this one, so they look and behave the same.
 */
export function SearchForm({
  locale,
  messages,
  id,
  defaultValue = "",
  autoFocus = false,
  className,
}: {
  locale: Locale;
  messages: Messages;
  id: string;
  defaultValue?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const { search } = messages;
  return (
    <form role="search" aria-label={search.label} action={localePath(locale, "/search")} method="get" className={className}>
      <div className="flex h-14 items-center border border-line bg-sunken focus-within:border-accent">
        <label htmlFor={id} className="sr-only">
          {search.label}
        </label>
        <span className="flex w-12 shrink-0 items-center justify-center text-muted" aria-hidden="true">
          <SearchIcon />
        </span>
        <input
          id={id}
          type="search"
          name="q"
          required
          maxLength={MAX_QUERY_LENGTH}
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          enterKeyHint="search"
          autoComplete="off"
          placeholder={search.placeholder}
          className="h-full w-0 min-w-0 flex-1 text-ellipsis bg-transparent text-base text-fg placeholder:text-muted focus:outline-none"
        />
        <button type="submit" className="h-full shrink-0 bg-accent px-5 text-base font-semibold text-on-accent hover:opacity-90">
          {search.submit}
        </button>
      </div>
    </form>
  );
}
