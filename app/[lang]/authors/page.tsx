import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { ArrowIcon, CreditIcon } from "@/components/site/icons";
import { LOCALE_INFO, isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { loadAuthors } from "@/lib/quotes/authors";
import { holdsRealQuotes } from "@/lib/quotes/topics";
import { pickLocalized } from "@/lib/quotes/types";
import { authorsBreadcrumbJsonLd, authorsMetadata } from "@/lib/seo";
import { authorPath, localePath } from "@/lib/site";

/** Whether any author has a real quote: until then the page asks search engines to leave it out. */
async function hasRealContent(): Promise<boolean> {
  return (await loadAuthors()).some((page) => holdsRealQuotes(page.quotes));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/authors">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return authorsMetadata(lang, await getMessages(lang), await hasRealContent());
}

/** The list of authors, in alphabetical order of their name in the page's language. An author with no published quote is not listed. */
export default async function AuthorsPage({ params }: PageProps<"/[lang]/authors">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { authors, demo } = messages;
  const pages = await loadAuthors();
  const onlyDemo = !pages.some((page) => holdsRealQuotes(page.quotes));
  const name = (page: (typeof pages)[number]) => pickLocalized(page.author.name, lang);
  const sorted = [...pages].sort((a, b) => name(a).localeCompare(name(b), LOCALE_INFO[lang].intl));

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

        {/* Rows separated by hairlines, not cards: the whole row is the link, a comfortable target on a phone. */}
        <ul aria-label={authors.listLabel} className="mt-10 max-w-3xl divide-y divide-line border-y border-line sm:mt-14">
          {sorted.map((page) => (
            <li key={page.author.slug}>
              <a
                href={localePath(lang, authorPath(page.author.slug))}
                className="group -mx-3 flex items-center gap-4 px-3 py-6 hover:bg-sunken sm:gap-6 sm:py-8"
              >
                <CreditIcon width={28} height={28} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-2xl leading-tight sm:text-3xl">{name(page)}</span>
                  <span className="mt-1 block text-sm text-muted">{pickLocalized(page.author.years, lang)}</span>
                  <span className="mt-1.5 block text-base leading-snug text-muted">{pickLocalized(page.author.description, lang)}</span>
                </span>
                <ArrowIcon width={22} height={22} className="shrink-0 text-muted group-hover:text-accent rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>

        <p className="mt-8 max-w-2xl text-base text-muted">{authors.note}</p>
      </div>

      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(authorsBreadcrumbJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
