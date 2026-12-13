import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AuthorAvatar } from "@/components/author/avatar";
import { DemoNote } from "@/components/quote/demo-note";
import { Pager } from "@/components/quote/pager";
import { QuoteBlock } from "@/components/quote/quote-block";
import { SearchForm } from "@/components/search/search-form";
import { ArrowIcon } from "@/components/site/icons";
import { TopicArt } from "@/components/topics/topic-art";
import { LOCALE_INFO, isLocale } from "@/lib/i18n/config";
import { interpolate, wrapQuote } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { LIST_PAGE_SIZE, parsePageParam } from "@/lib/quotes/paging";
import { presentQuote } from "@/lib/quotes/present";
import { GROUP_LIMIT, loadSearchCorpus, MAX_QUERY_LENGTH, parseSearchQuery, searchCorpus } from "@/lib/quotes/search";
import { pickLocalized } from "@/lib/quotes/types";
import { searchMetadata } from "@/lib/seo";
import { authorPath, localePath, topicPath } from "@/lib/site";

function firstValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/search">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const query = parseSearchQuery((await searchParams).q);
  return searchMetadata(lang, await getMessages(lang), query?.text ?? null);
}

/** A sentence with the search in it, set apart (`bdi`) so an Arabic search inside an English sentence, or the other way round, keeps its own direction. */
function sentence(template: string, query: ReactNode): ReactNode {
  const [before = "", after = ""] = template.split("{query}");
  return (
    <>
      {before}
      <bdi>{query}</bdi>
      {after}
    </>
  );
}

/**
 * What the library holds for a search: the authors and topics whose name matches, then the quotes, best first, a page at a time.
 * It is a page of results for a made-up word as often as for a real one, so it is never offered to search engines.
 */
export default async function SearchPage({ params, searchParams }: PageProps<"/[lang]/search">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { search, quotes, demo } = messages;
  const raw = await searchParams;
  const typed = firstValue(raw.q).replace(/\s+/gu, " ").trim().slice(0, MAX_QUERY_LENGTH);
  const query = parseSearchQuery(raw.q);
  const number = parsePageParam(raw.page);
  const intl = LOCALE_INFO[lang].intl;
  const count = (value: number) => value.toLocaleString(intl);

  let body: ReactNode = null;
  if (query !== null) {
    const corpus = await loadSearchCorpus();
    const results = searchCorpus(corpus, query, { locale: lang, page: number, pageSize: LIST_PAGE_SIZE });
    // A page past the last one is an address that does not exist, not an empty page.
    if (number > 1 && results.quotes.items.length === 0) notFound();

    const everything = results.quotes.total + results.authors.total + results.themes.total;
    const themeNames = Object.fromEntries(corpus.themes.map((theme) => [theme.slug, theme.name]));
    const views = results.quotes.items.map((quote) => presentQuote(quote, lang));
    const shown = wrapQuote(query.text, lang);
    const pageHref = (target: number) => {
      const next = new URLSearchParams({ q: query.text });
      if (target > 1) next.set("page", String(target));
      return `${localePath(lang, "/search")}?${next.toString()}`;
    };
    const truncated = results.authors.total > GROUP_LIMIT || results.themes.total > GROUP_LIMIT;

    body = (
      <>
        <p className="mt-8 text-lg text-muted" aria-live="polite">
          {sentence(everything === 0 ? search.noResults : search.resultsFor, shown)}
        </p>

        {everything === 0 ? (
          <p className="mt-5 flex flex-wrap gap-x-8 gap-y-2 text-base">
            <a href={localePath(lang, "/authors")} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-accent">
              {messages.header.nav.authors}
            </a>
            <a href={localePath(lang, "/topics")} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-accent">
              {messages.header.nav.topics}
            </a>
          </p>
        ) : null}

        {results.authors.items.length > 0 ? (
          <section aria-labelledby="search-authors" className="mt-10 max-w-5xl">
            <h2 id="search-authors" className="font-serif text-2xl font-medium">
              {interpolate(search.authorsHeading, { count: count(results.authors.total) })}
            </h2>
            <ul aria-label={search.authorsLabel} className="mt-4 grid gap-3 sm:grid-cols-2">
              {results.authors.items.map(({ author, quoteCount }) => (
                <li key={author.slug} className="min-w-0">
                  <a
                    href={localePath(lang, authorPath(author.slug))}
                    className="group flex h-full items-center gap-4 border border-line p-4 hover:border-accent hover:bg-sunken"
                  >
                    <AuthorAvatar slug={author.slug} name={pickLocalized(author.name, lang)} locale={lang} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-serif text-xl leading-tight [overflow-wrap:anywhere]">{pickLocalized(author.name, lang)}</span>
                      <span className="mt-1 line-clamp-2 block text-sm leading-snug text-muted">{pickLocalized(author.description, lang)}</span>
                    </span>
                    <span className="text-sm text-muted">{count(quoteCount)}</span>
                    <ArrowIcon width={20} height={20} className="shrink-0 text-muted group-hover:text-accent rtl:-scale-x-100" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {results.themes.items.length > 0 ? (
          <section aria-labelledby="search-topics" className="mt-10 max-w-5xl">
            <h2 id="search-topics" className="font-serif text-2xl font-medium">
              {interpolate(search.topicsHeading, { count: count(results.themes.total) })}
            </h2>
            <ul aria-label={search.topicsLabel} className="mt-4 grid gap-3 min-[560px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {results.themes.items.map(({ theme, quoteCount }) => (
                <li key={theme.slug} className="min-w-0">
                  <a
                    href={localePath(lang, topicPath(theme.slug))}
                    className="group flex h-full min-w-0 items-center gap-3 border border-line p-3 hover:border-accent hover:bg-sunken"
                  >
                    <span className="block h-12 w-12 shrink-0 overflow-hidden rounded-sm border border-line">
                      <TopicArt slug={theme.slug} category={theme.category} />
                    </span>
                    <span className="min-w-0 flex-1 font-serif text-lg font-medium leading-tight hyphens-auto [overflow-wrap:anywhere]">{pickLocalized(theme.name, lang)}</span>
                    <span className="shrink-0 text-sm text-muted">{count(quoteCount)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {truncated ? <p className="mt-6 max-w-2xl text-sm text-muted">{interpolate(search.refine, { shown: GROUP_LIMIT })}</p> : null}

        {views.length > 0 ? (
          <section aria-labelledby="search-quotes" className="mt-10">
            <h2 id="search-quotes" className="font-serif text-2xl font-medium">
              {interpolate(search.quotesHeading, { count: count(results.quotes.total) })}
            </h2>
            {results.quotes.items.some((quote) => quote.isDemo) ? <DemoNote badge={demo.badge}>{quotes.demoNotice}</DemoNote> : null}
            <div aria-label={search.quotesLabel} className="mt-4 max-w-3xl divide-y divide-line border border-line">
              {views.map((view) => (
                <QuoteBlock key={view.id} view={view} locale={lang} messages={messages} themeNames={themeNames} />
              ))}
            </div>
            <Pager locale={lang} page="/search" number={number} hasMore={results.quotes.hasMore} messages={messages} hrefFor={pageHref} />
          </section>
        ) : null}
      </>
    );
  } else if (typed !== "") {
    body = <p className="mt-8 text-lg text-muted">{search.tooShort}</p>;
  } else {
    body = <p className="mt-8 max-w-2xl text-lg text-muted">{search.hint}</p>;
  }

  return (
    <section aria-labelledby="search-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <h1 id="search-title" className="text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight">
          {search.title}
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">{search.lead}</p>
        <SearchForm locale={lang} messages={messages} id="page-search" defaultValue={query?.text ?? typed} autoFocus={typed === ""} className="mt-8 max-w-2xl" />
        {body}
      </div>
    </section>
  );
}
