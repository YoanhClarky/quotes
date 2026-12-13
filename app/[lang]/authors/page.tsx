import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthorAvatar } from "@/components/author/avatar";
import { DemoNote } from "@/components/quote/demo-note";
import { ArrowIcon } from "@/components/site/icons";
import { isLocale } from "@/lib/i18n/config";
import { formatCount } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { AUTHOR_CATEGORIES, type AuthorCategory, pickLocalized } from "@/lib/quotes/types";
import { authorsBreadcrumbJsonLd, authorsMetadata } from "@/lib/seo";
import { localePath } from "@/lib/site";

/** Whether any author has a real quote: until then the page asks search engines to leave it out. */
async function hasRealContent(): Promise<boolean> {
  return (await getQuoteRepository().catalogueStats()).realQuotes > 0;
}

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/authors">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const metadata = authorsMetadata(lang, await getMessages(lang), await hasRealContent());
  const query = await searchParams;
  return query.category || query.page ? { ...metadata, robots: { index: false, follow: true } } : metadata;
}

/** Category overview first, then the authors of each category in the page language. Authors may not have a quote yet. */
export default async function AuthorsPage({ params, searchParams }: PageProps<"/[lang]/authors">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { authors, demo } = messages;
  const query = await searchParams;
  const category = AUTHOR_CATEGORIES.find((candidate) => candidate === query.category) as AuthorCategory | undefined;
  const parsedPage = Number(query.page ?? "1");
  const pageNumber = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const repository = getQuoteRepository();
  const [stats, catalogue] = await Promise.all([
    repository.catalogueStats(),
    category ? repository.authorCatalogue({ category, locale: lang, limit: 50, page: pageNumber }) : Promise.resolve(null),
  ]);
  const onlyDemo = stats.realQuotes === 0;
  const categoryCounts = (candidate: AuthorCategory) => stats.categories[candidate] ?? { authors: 0, quotes: 0 };
  const countText = (category: (typeof AUTHOR_CATEGORIES)[number]) =>
    authors.categoryCount
      .replace("{authors}", formatCount(categoryCounts(category).authors, lang))
      .replace("{quotes}", formatCount(categoryCounts(category).quotes, lang));
  const totalText = authors.catalogueCount
    .replace("{authors}", formatCount(stats.authors, lang))
    .replace("{quotes}", formatCount(stats.quotes, lang));

  return (
    <section aria-labelledby="authors-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <h1
          id="authors-title"
          className="text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
        >
          {authors.title}
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">{authors.lead}</p>
        {onlyDemo ? <DemoNote badge={demo.badge}>{authors.demoNotice}</DemoNote> : null}

        <p className="mt-6 text-sm font-medium text-accent">{totalText}</p>

        {category && catalogue ? (
          <section aria-labelledby="author-category-title" className="mt-8 max-w-3xl">
            <a href={localePath(lang, "/authors")} className="inline-flex min-h-11 items-center gap-2 text-base text-muted underline-offset-4 hover:text-fg hover:underline">
              <ArrowIcon width={18} height={18} className="rotate-180 rtl:rotate-0" />
              {authors.back}
            </a>
            <h2 id="author-category-title" className="mt-5 font-serif text-3xl font-medium">
              {authors.categories[category]}
            </h2>
            <p className="mt-2 text-sm text-muted">{countText(category)}</p>
            <ul aria-label={authors.listLabel} className="mt-6 divide-y divide-line border-y border-line">
              {catalogue.items.map(({ author, quoteCount }) => (
                <li key={author.slug}>
                  <a
                    href={localePath(lang, `/authors/${author.slug}`)}
                    className="group -mx-3 flex items-center gap-4 px-3 py-6 hover:bg-sunken sm:gap-6 sm:py-8"
                  >
                    <AuthorAvatar slug={author.slug} name={pickLocalized(author.name, lang)} locale={lang} size="lg" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-serif text-2xl leading-tight sm:text-3xl">{pickLocalized(author.name, lang)}</span>
                      <span className="mt-1 block text-sm text-muted">{pickLocalized(author.years, lang)}</span>
                      <span className="mt-1.5 block text-base leading-snug text-muted">{pickLocalized(author.description, lang)}</span>
                    </span>
                    <span className="text-sm text-muted">{formatCount(quoteCount, lang)}</span>
                    <ArrowIcon width={22} height={22} className="shrink-0 text-muted group-hover:text-accent rtl:-scale-x-100" />
                  </a>
                </li>
              ))}
            </ul>
            <nav aria-label={authors.paginationLabel} className="mt-6 flex justify-between">
              {pageNumber > 1 ? (
                <a href={`?category=${category}&page=${pageNumber - 1}`} className="underline underline-offset-4">{authors.previous}</a>
              ) : <span />}
              {catalogue.hasMore ? (
                <a href={`?category=${category}&page=${pageNumber + 1}`} className="underline underline-offset-4">{authors.next}</a>
              ) : null}
            </nav>
          </section>
        ) : (
          <>
            <ul aria-label={authors.listLabel} className="mt-6 grid max-w-5xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AUTHOR_CATEGORIES.map((categoryItem) => {
                const counts = categoryCounts(categoryItem);
                if (counts.authors === 0) return null;
                return (
                  <li key={categoryItem}>
                    <a
                      href={`?category=${categoryItem}`}
                      className="group flex min-h-28 flex-col justify-between border border-line p-5 hover:border-accent hover:bg-sunken"
                    >
                      <span className="font-serif text-xl font-medium">{authors.categories[categoryItem]}</span>
                      <span className="mt-4 flex items-end justify-between gap-3 text-sm text-muted">
                        <span>{countText(categoryItem)}</span>
                        <ArrowIcon width={18} height={18} className="shrink-0 text-accent rtl:-scale-x-100" />
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
            <p className="mt-8 max-w-2xl text-base text-muted">{authors.note}</p>
          </>
        )}
      </div>

      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(authorsBreadcrumbJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
