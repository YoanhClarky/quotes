import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CharacterPicture } from "@/components/author/character-picture";
import { AuthorPortrait } from "@/components/author/portrait";
import { DemoNote } from "@/components/quote/demo-note";
import { Pager } from "@/components/quote/pager";
import { QuoteBlock } from "@/components/quote/quote-block";
import { JsonLd } from "@/components/seo/json-ld";
import { ArrowIcon, CreditIcon } from "@/components/site/icons";
import { characterImageFor } from "@/lib/authors/characters";
import { portraitFor } from "@/lib/authors/portraits";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageWorthIndexing } from "@/lib/quotes/indexing";
import { parsePageParam } from "@/lib/quotes/paging";
import { presentQuote } from "@/lib/quotes/present";
import { loadAuthor } from "@/lib/quotes/authors";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { pickLocalized } from "@/lib/quotes/types";
import { authorAbout, authorMetadata, authorsBreadcrumbJsonLd, collectionJsonLd } from "@/lib/seo";
import { authorPath, localePath } from "@/lib/site";

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/authors/[author]">): Promise<Metadata> {
  const { lang, author: slug } = await params;
  if (!isLocale(lang)) return {};
  const number = parsePageParam((await searchParams).page);
  const page = await loadAuthor(slug, undefined, number);
  if (page === null) return {};
  const first = page.quotes[0];
  return authorMetadata(lang, await getMessages(lang), page.author, pageWorthIndexing(page.quotes, number), {
    quote: first ? presentQuote(first, lang).text : undefined,
    pageNumber: number,
  });
}

/**
 * One author and their quotes. The route accepts any word, so the proxy is what answers 404 for an
 * author that does not exist (it rewrites the address to the site's own 404 page); the check below
 * is only a safety net, because `notFound()` from here would give a bare error page, not the site's.
 */
export default async function AuthorPage({ params, searchParams }: PageProps<"/[lang]/authors/[author]">) {
  const { lang, author: slug } = await params;
  if (!isLocale(lang)) notFound();
  const number = parsePageParam((await searchParams).page);
  const page = await loadAuthor(slug, undefined, number);
  if (page === null) notFound();
  // A page past the end of the list is an address that does not exist, not an empty page.
  if (number > 1 && page.quotes.length === 0) notFound();

  const messages = await getMessages(lang);
  const { authors, demo } = messages;
  const { author, quotes } = page;
  const themes = await getQuoteRepository().registeredThemes();
  const themeNames = Object.fromEntries(themes.map((theme) => [theme.slug, theme.name]));
  const views = quotes.map((quote) => presentQuote(quote, lang));
  const portrait = portraitFor(author.slug);
  const character = portrait === null ? characterImageFor(author.slug) : null;
  const picture = portrait !== null || character !== null;

  return (
    <section aria-labelledby="author-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <a
          href={localePath(lang, "/authors")}
          className="inline-flex min-h-11 items-center gap-2 text-base text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          <ArrowIcon width={18} height={18} className="rotate-180 rtl:rotate-0" />
          {authors.back}
        </a>

        <div className={picture ? "mt-3 flex items-start gap-5 sm:mt-6 sm:gap-8" : "mt-3 sm:mt-6"}>
          {portrait ? <AuthorPortrait portrait={portrait} name={pickLocalized(author.name, lang)} messages={messages} /> : null}
          {character ? <CharacterPicture image={character} name={pickLocalized(author.name, lang)} messages={messages} /> : null}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-4">
              {picture ? null : <CreditIcon width={36} height={36} className="shrink-0 text-accent" />}
              <h1
                id="author-title"
                className="min-w-0 text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
              >
                {pickLocalized(author.name, lang)}
              </h1>
            </div>
            <p className="mt-3 text-base text-muted sm:mt-4">{pickLocalized(author.years, lang)}</p>
            <p className="mt-2 max-w-2xl text-pretty text-lg leading-snug text-muted sm:text-xl sm:leading-relaxed">
              {pickLocalized(author.description, lang)}
            </p>
          </div>
        </div>
        {quotes.some((quote) => quote.isDemo) ? <DemoNote badge={demo.badge}>{authors.demoNotice}</DemoNote> : null}

        {views.length > 0 ? (
          // A single column of quotes between hairlines: it reads like a list whatever the count.
          <div className="mt-10 max-w-3xl divide-y divide-line border border-line sm:mt-14">
            {views.map((view) => (
              <QuoteBlock key={view.id} view={view} locale={lang} messages={messages} authorLink={false} themeNames={themeNames} />
            ))}
          </div>
        ) : (
          <p className="mt-10 max-w-2xl text-lg text-muted">{authors.empty}</p>
        )}

        <Pager locale={lang} page={authorPath(author.slug)} number={number} hasMore={page.hasMore} messages={messages} />
      </div>

      <JsonLd
        data={[
          authorsBreadcrumbJsonLd(lang, messages, author),
          ...(quotes.some((quote) => !quote.isDemo)
            ? [
                collectionJsonLd(lang, {
                  page: authorPath(author.slug),
                  number,
                  name: pickLocalized(author.name, lang),
                  description: pickLocalized(author.description, lang),
                  quoteIds: quotes.filter((quote) => !quote.isDemo).map((quote) => quote.id),
                  about: authorAbout(lang, author, portrait),
                }),
              ]
            : []),
        ]}
      />
    </section>
  );
}
