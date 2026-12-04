import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { QuoteBlock } from "@/components/quote/quote-block";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { presentQuote } from "@/lib/quotes/present";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { quotesBreadcrumbJsonLd, quotesMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/quotes">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const [stats, messages] = await Promise.all([getQuoteRepository().catalogueStats(), getMessages(lang)]);
  return quotesMetadata(lang, messages, stats.realQuotes > 0);
}

export default async function QuotesPage({ params }: PageProps<"/[lang]/quotes">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { quotes, demo } = messages;
  const repository = getQuoteRepository();
  const [{ items }, themes] = await Promise.all([
    repository.list({ limit: 50, page: 1, random: true }),
    repository.registeredThemes(),
  ]);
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
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(quotesBreadcrumbJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
