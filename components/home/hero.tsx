import { QuoteTile } from "@/components/quote/quote-tile";
import { SearchForm } from "@/components/search/search-form";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";
import { localePath } from "@/lib/site";

/**
 * The first screen: what the site is, one clear action, and the thing it will make, shown. The
 * poster is the demo quote set as the image the visual creator will produce, labelled as demo.
 * The search box is a plain form that opens the search page (it works without JavaScript).
 */
export function Hero({ view, locale, messages }: { view: QuoteView | undefined; locale: Locale; messages: Messages }) {
  const { hero, demo } = messages;

  return (
    <section aria-labelledby="hero-title">
      <div className="page-w grid items-center gap-12 pb-16 pt-12 sm:pb-24 sm:pt-16 lg:grid-cols-[1.2fr_0.8fr] lg:gap-20">
        <div className="min-w-0">
          <p className="eyebrow flex items-center gap-3">
            <span className="h-px w-8 bg-accent" aria-hidden="true" />
            {hero.eyebrow}
          </p>

          <h1
            id="hero-title"
            className="mt-5 text-balance font-serif text-[clamp(2.6rem,5.4vw,4.75rem)] font-medium leading-[1.04] tracking-tight"
          >
            {hero.title}
          </h1>

          <p className="mt-6 max-w-xl text-pretty text-lg leading-relaxed text-muted sm:text-xl">{hero.lead}</p>

          <SearchForm locale={locale} messages={messages} id="quote-search" className="mt-9 max-w-xl" />

          <a
            href={localePath(locale, "/create")}
            className="mt-7 inline-flex h-12 items-center bg-accent px-7 text-base font-semibold text-on-accent hover:opacity-90"
          >
            {hero.cta}
          </a>
        </div>

        {view ? (
          <figure data-nosnippet className="mx-auto w-full min-w-0 max-w-sm lg:max-w-none">
            <QuoteTile view={view} locale={locale} style="clay" format="portrait" />
            <figcaption className="mt-3 text-sm text-muted">{demo.badge}</figcaption>
          </figure>
        ) : null}
      </div>
    </section>
  );
}
