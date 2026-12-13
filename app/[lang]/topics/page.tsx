import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { ArrowIcon } from "@/components/site/icons";
import { TopicArt } from "@/components/topics/topic-art";
import { TopicIcon } from "@/components/topics/topic-icon";
import { LOCALE_INFO, isLocale } from "@/lib/i18n/config";
import { formatCount } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { filterTopics, loadTopics, TOPIC_CATALOGUE_PAGE_SIZE } from "@/lib/quotes/topics";
import { pickLocalized, THEME_CATEGORIES } from "@/lib/quotes/types";
import { topicsBreadcrumbJsonLd, topicsMetadata } from "@/lib/seo";
import { localePath, topicPath } from "@/lib/site";

function firstParameter(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function hasRealContent(): Promise<boolean> {
  return (await loadTopics()).some((topic) => topic.hasRealQuotes);
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/topics">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const metadata = topicsMetadata(lang, await getMessages(lang), await hasRealContent());
  const query = await searchParams;
  const isFiltered = query.q !== undefined || query.category !== undefined || query.page !== undefined;
  return isFiltered ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

export default async function TopicsPage({ params, searchParams }: PageProps<"/[lang]/topics">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { topics, demo } = messages;
  const query = await searchParams;
  const search = firstParameter(query.q).trim().slice(0, 120);
  const rawCategory = firstParameter(query.category);
  const category = THEME_CATEGORIES.find((candidate) => candidate === rawCategory);
  const pageValue = Number(firstParameter(query.page) || "1");
  const requestedPage = Number.isSafeInteger(pageValue) && pageValue > 0 ? pageValue : 1;
  const available = await loadTopics();
  const hasRealContent = available.some((topic) => topic.hasRealQuotes);
  const hasDemoQuotes = available.some((topic) => topic.hasDemoQuotes);
  const locale = LOCALE_INFO[lang].intl;
  const matching = filterTopics(available, search, category, lang, topics.categories);
  const pageCount = Math.max(1, Math.ceil(matching.length / TOPIC_CATALOGUE_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const pageTopics = matching.slice((page - 1) * TOPIC_CATALOGUE_PAGE_SIZE, page * TOPIC_CATALOGUE_PAGE_SIZE);
  const categories = THEME_CATEGORIES.filter((candidate) => available.some((topic) => topic.category === candidate));
  const hasFilters = search.length > 0 || category !== undefined;
  const pageHref = (nextPage: number) => {
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (category) params.set("category", category);
    params.set("page", String(nextPage));
    return `${localePath(lang, "/topics")}?${params.toString()}`;
  };

  return (
    <section aria-labelledby="topics-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <h1
          id="topics-title"
          className="text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
        >
          {topics.title}
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">{topics.lead}</p>
        {!hasRealContent && hasDemoQuotes ? <DemoNote badge={demo.badge}>{topics.demoNotice}</DemoNote> : null}

        <form action={localePath(lang, "/topics")} method="get" className="mt-8 grid max-w-5xl gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(12rem,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="topic-search" className="mb-1.5 block text-sm font-medium">{topics.searchLabel}</label>
            <input
              id="topic-search"
              type="search"
              name="q"
              maxLength={120}
              defaultValue={search}
              placeholder={topics.searchPlaceholder}
              className="min-h-11 w-full border border-line bg-paper px-3 text-base text-fg"
            />
          </div>
          <div>
            <label htmlFor="topic-category" className="mb-1.5 block text-sm font-medium">{topics.categoryLabel}</label>
            <select
              id="topic-category"
              name="category"
              defaultValue={category ?? ""}
              className="min-h-11 w-full border border-line bg-paper px-3 text-base text-fg"
            >
              <option value="">{topics.allCategories}</option>
              {categories.map((candidate) => (
                <option key={candidate} value={candidate}>
                  {topics.categories[candidate]} ({formatCount(available.filter((topic) => topic.category === candidate).length, lang)})
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-h-11 items-center gap-4">
            <button type="submit" className="min-h-11 bg-accent px-5 text-sm font-medium text-white hover:opacity-90">
              {topics.filterAction}
            </button>
            {hasFilters ? (
              <a href={localePath(lang, "/topics")} className="text-sm text-muted underline underline-offset-4 hover:text-fg">
                {topics.clearFilters}
              </a>
            ) : null}
          </div>
        </form>

        <p className="mt-5 text-sm text-muted" aria-live="polite">
          {topics.resultCount.replace("{count}", formatCount(matching.length, lang))}
        </p>

        {pageTopics.length > 0 ? (
          <ul aria-label={topics.listLabel} className="mt-5 grid max-w-5xl grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
            {pageTopics.map((topic) => (
              <li key={topic.slug} className="h-full min-w-0">
                <a
                  href={localePath(lang, topicPath(topic.slug))}
                  className="group flex h-full min-h-32 min-w-0 flex-col border border-line hover:border-accent hover:bg-sunken sm:min-h-40"
                >
                  <span className="block h-20 overflow-hidden border-b border-line sm:h-24">
                    <TopicArt slug={topic.slug} category={topic.category} />
                  </span>
                  <span className="flex flex-1 flex-col p-4 sm:p-5">
                  {/* Long names (German compounds, "Responsabilidade") must wrap inside the card: the flex children may shrink, and a word that still does not fit is hyphenated or broken. */}
                  <span className="flex items-center justify-between gap-3">
                    <span className="min-w-0 font-serif text-lg font-medium leading-tight hyphens-auto [overflow-wrap:anywhere] sm:text-xl">{pickLocalized(topic.name, lang)}</span>
                    <TopicIcon theme={topic.slug} width={24} height={24} className="shrink-0 text-accent" />
                  </span>
                  <span className="mt-4 flex flex-1 items-end justify-between gap-3 text-sm leading-relaxed text-muted">
                    <span className="min-w-0 hyphens-auto [overflow-wrap:anywhere]">{pickLocalized(topic.description, lang)}</span>
                    <ArrowIcon width={18} height={18} className="shrink-0 text-accent rtl:-scale-x-100" />
                  </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-8 max-w-2xl text-base text-muted">{topics.noResults}</p>
        )}

        {pageCount > 1 ? (
          <nav aria-label={topics.paginationLabel} className="mt-8 flex max-w-5xl items-center justify-between gap-4">
            {page > 1 ? (
              <a href={pageHref(page - 1)} className="min-h-11 content-center underline underline-offset-4">{topics.previous}</a>
            ) : <span />}
            <span className="text-sm text-muted">
              {topics.pageCount.replace("{page}", page.toLocaleString(locale)).replace("{pages}", pageCount.toLocaleString(locale))}
            </span>
            {page < pageCount ? (
              <a href={pageHref(page + 1)} className="min-h-11 content-center underline underline-offset-4">{topics.next}</a>
            ) : <span />}
          </nav>
        ) : null}

        <p className="mt-8 max-w-2xl text-base text-muted">{topics.note}</p>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(topicsBreadcrumbJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
