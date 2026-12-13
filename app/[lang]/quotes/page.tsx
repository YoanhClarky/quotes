import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { Pager } from "@/components/quote/pager";
import { QuoteBlock } from "@/components/quote/quote-block";
import { JsonLd } from "@/components/seo/json-ld";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { LIST_PAGE_SIZE, parsePageParam } from "@/lib/quotes/paging";
import { presentQuote } from "@/lib/quotes/present";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { collectionJsonLd, quotesBreadcrumbJsonLd, quotesMetadata } from "@/lib/seo";

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/quotes">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const number = parsePageParam((await searchParams).page);
  const [stats, messages] = await Promise.all([getQuoteRepository().catalogueStats(), getMessages(lang)]);
  return quotesMetadata(lang, messages, stats.realQuotes > 0, number);
}

/**
 * Every quote of the library, newest first, a page at a time. The order is the same on every visit
 * (a page that reshuffled itself would show a crawler a different page each time, and a visitor
 * could never find a quote again); the list is the way to every quote page.
 */
export default async function QuotesPage({ params, searchParams }: PageProps<"/[lang]/quotes">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const number = parsePageParam((await searchParams).page);

  const messages = await getMessages(lang);
  const { quotes, demo } = messages;
  const repository = getQuoteRepository();
  const [{ items, hasMore }, themes] = await Promise.all([
    repository.list({ limit: LIST_PAGE_SIZE, page: number }),
    repository.registeredThemes(),
  ]);
  // A page past the end of the list is an address that does not exist, not an empty page.
  if (number > 1 && items.length === 0) notFound();
  const themeNames = Object.fromEntries(themes.map((theme) => [theme.slug, theme.name]));
  const views = items.map((quote) => presentQuote(quote, lang));

  return (
    <section aria-labelledby="quotes-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <h1
          id="quotes-title"
          className="text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
        >
          {quotes.title}
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">
          {quotes.lead}
        </p>
        {items.some((quote) => quote.isDemo) ? <DemoNote badge={demo.badge}>{quotes.demoNotice}</DemoNote> : null}

        {views.length > 0 ? (
          <div
            aria-label={quotes.listLabel}
            className="mt-10 max-w-3xl divide-y divide-line border border-line sm:mt-14"
          >
            {views.map((view) => (
              <QuoteBlock key={view.id} view={view} locale={lang} messages={messages} themeNames={themeNames} />
            ))}
          </div>
        ) : (
          <p className="mt-10 max-w-2xl text-lg text-muted">{quotes.empty}</p>
        )}

        <Pager locale={lang} page="/quotes" number={number} hasMore={hasMore} messages={messages} />
      </div>

      <JsonLd
        data={[
          quotesBreadcrumbJsonLd(lang, messages),
          ...(items.some((quote) => !quote.isDemo)
            ? [
                collectionJsonLd(lang, {
                  page: "/quotes",
                  number,
                  name: quotes.title,
                  description: quotes.metaDescription,
                  quoteIds: items.filter((quote) => !quote.isDemo).map((quote) => quote.id),
                }),
              ]
            : []),
        ]}
      />
    </section>
  );
}
