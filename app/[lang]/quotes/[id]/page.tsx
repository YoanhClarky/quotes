import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { QuoteBlock } from "@/components/quote/quote-block";
import { JsonLd } from "@/components/seo/json-ld";
import { ArrowIcon } from "@/components/site/icons";
import { portraitFor } from "@/lib/authors/portraits";
import { isLocale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { presentQuote } from "@/lib/quotes/present";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { QUOTE_ID_PATTERN, pickLocalized } from "@/lib/quotes/types";
import { quoteBreadcrumbJsonLd, quoteJsonLd, quoteMetadata } from "@/lib/seo";
import { authorPath, localePath, topicPath } from "@/lib/site";

/** How many other quotes of the same author, and of the same topic, the page offers to read next. */
const RELATED = 3;

export async function generateMetadata({ params }: PageProps<"/[lang]/quotes/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  if (!isLocale(lang) || !QUOTE_ID_PATTERN.test(id)) return {};
  const quote = await getQuoteRepository().findById(id);
  if (quote === null) return {};
  return quoteMetadata(lang, await getMessages(lang), presentQuote(quote, lang), !quote.isDemo);
}

/**
 * One quote on a page of its own: what a search for its words, or a shared link, lands on. The
 * route accepts any well-formed id, so the proxy answers 404 for a malformed one and the check
 * below answers it for one that does not exist (see the author page for why the page itself
 * cannot render the site's 404).
 */
export default async function QuotePage({ params }: PageProps<"/[lang]/quotes/[id]">) {
  const { lang, id } = await params;
  if (!isLocale(lang) || !QUOTE_ID_PATTERN.test(id)) notFound();

  const repository = getQuoteRepository();
  const quote = await repository.findById(id);
  if (quote === null) notFound();

  const [messages, themes, sameAuthor, sameTopic] = await Promise.all([
    getMessages(lang),
    repository.registeredThemes(),
    repository.list({ author: quote.author.slug, limit: RELATED + 1, page: 1 }),
    repository.list({ theme: quote.theme, limit: RELATED * 2 + 1, page: 1 }),
  ]);
  const { quotePage, quotes, demo } = messages;
  const themeNames = Object.fromEntries(themes.map((theme) => [theme.slug, theme.name]));
  const topicName = themeNames[quote.theme] ? pickLocalized(themeNames[quote.theme], lang) : quote.theme;

  const view = presentQuote(quote, lang);
  const byAuthor = sameAuthor.items.filter((other) => other.id !== quote.id).slice(0, RELATED);
  const onTopic = sameTopic.items
    .filter((other) => other.id !== quote.id && !byAuthor.some((shown) => shown.id === other.id))
    .slice(0, RELATED);

  return (
    <section aria-labelledby="quote-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <a
          href={localePath(lang, authorPath(quote.author.slug))}
          className="inline-flex min-h-11 items-center gap-2 text-base text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          <ArrowIcon width={18} height={18} className="rotate-180 rtl:rotate-0" />
          {interpolate(quotePage.backToAuthor, { author: view.author })}
        </a>

        <h1
          id="quote-title"
          className="mt-3 min-w-0 text-balance font-serif text-[clamp(1.75rem,4.5vw,3rem)] font-medium leading-[1.1] tracking-tight sm:mt-6"
        >
          {interpolate(quotePage.heading, { author: view.author })}
        </h1>
        {quote.isDemo ? <DemoNote badge={demo.badge}>{quotes.demoNotice}</DemoNote> : null}

        <div className="mt-8 max-w-3xl border border-line sm:mt-12">
          <QuoteBlock view={view} locale={lang} messages={messages} permalink={false} themeNames={themeNames} />
        </div>

        {byAuthor.length > 0 ? (
          <section aria-labelledby="more-by-author" className="mt-14 sm:mt-20">
            <h2 id="more-by-author" className="max-w-3xl text-balance font-serif text-2xl font-medium leading-tight sm:text-3xl">
              <a
                href={localePath(lang, authorPath(quote.author.slug))}
                className="underline decoration-line underline-offset-4 hover:decoration-fg"
              >
                {interpolate(quotePage.moreByAuthor, { author: view.author })}
              </a>
            </h2>
            <div className="mt-6 max-w-3xl divide-y divide-line border border-line sm:mt-8">
              {byAuthor.map((other) => (
                <QuoteBlock key={other.id} view={presentQuote(other, lang)} locale={lang} messages={messages} authorLink={false} themeNames={themeNames} />
              ))}
            </div>
          </section>
        ) : null}

        {onTopic.length > 0 ? (
          <section aria-labelledby="more-on-topic" className="mt-14 sm:mt-20">
            <h2 id="more-on-topic" className="max-w-3xl text-balance font-serif text-2xl font-medium leading-tight sm:text-3xl">
              <a
                href={localePath(lang, topicPath(quote.theme))}
                className="underline decoration-line underline-offset-4 hover:decoration-fg"
              >
                {interpolate(quotePage.moreOnTopic, { topic: topicName })}
              </a>
            </h2>
            <div className="mt-6 max-w-3xl divide-y divide-line border border-line sm:mt-8">
              {onTopic.map((other) => (
                <QuoteBlock key={other.id} view={presentQuote(other, lang)} locale={lang} messages={messages} topicLink={false} themeNames={themeNames} />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Nothing is described about a demo quote: it is sample content, and its page is noindex. */}
      {quote.isDemo ? null : (
        <JsonLd data={[quoteBreadcrumbJsonLd(lang, messages, view), quoteJsonLd(lang, quote, view, { name: topicName, path: localePath(lang, topicPath(quote.theme)) }, portraitFor(quote.author.slug))]} />
      )}
    </section>
  );
}
