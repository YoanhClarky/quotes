import { SearchIcon } from "@/components/site/icons";
import { LogoMark } from "@/components/site/logo";
import type { Messages } from "@/lib/i18n/messages";

/**
 * The first screen: what the site is, and a search box that is visibly not connected yet. The
 * box is disabled and says why, so nobody takes it for a working feature.
 */
export function Hero({ messages }: { messages: Messages }) {
  const { hero, search } = messages;

  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden">
      <LogoMark
        aria-hidden="true"
        className="pointer-events-none absolute -end-6 -top-4 hidden h-[26rem] w-[26rem] text-accent opacity-[0.07] lg:block"
      />

      <div className="page-w relative pb-16 pt-14 sm:pb-24 sm:pt-20">
        <p className="eyebrow flex items-center gap-3">
          <span className="h-px w-8 bg-accent" aria-hidden="true" />
          {hero.eyebrow}
        </p>

        <h1
          id="hero-title"
          className="mt-6 max-w-4xl text-balance font-serif text-[clamp(2.6rem,7vw,5.5rem)] font-medium leading-[1.04] tracking-tight"
        >
          {hero.title}
        </h1>

        <p className="mt-7 max-w-2xl text-pretty text-lg leading-relaxed text-muted sm:text-xl">{hero.lead}</p>

        <form role="search" aria-label={search.label} className="mt-10 max-w-2xl">
          <div className="flex h-14 items-stretch border border-line bg-sunken">
            <label htmlFor="quote-search" className="sr-only">
              {search.label}
            </label>
            <span className="flex w-12 items-center justify-center text-muted" aria-hidden="true">
              <SearchIcon />
            </span>
            <input
              id="quote-search"
              type="search"
              disabled
              aria-describedby="search-note"
              placeholder={search.placeholder}
              className="min-w-0 flex-1 bg-transparent pe-3 text-base text-fg placeholder:text-muted disabled:cursor-not-allowed"
            />
            <button
              type="submit"
              disabled
              className="hidden border-s border-line px-5 text-sm font-semibold text-muted disabled:cursor-not-allowed sm:block"
            >
              {search.button}
            </button>
          </div>
          <p id="search-note" className="mt-3 text-sm text-muted">
            {search.note}
          </p>
        </form>

        <p className="mt-10 flex items-start gap-3 text-sm text-muted">
          <span className="mt-[0.45rem] h-2 w-2 shrink-0 bg-accent" aria-hidden="true" />
          {hero.status}
        </p>
      </div>
    </section>
  );
}
