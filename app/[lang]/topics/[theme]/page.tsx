import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { Pager } from "@/components/quote/pager";
import { QuoteBlock } from "@/components/quote/quote-block";
import { JsonLd } from "@/components/seo/json-ld";
import { ArrowIcon } from "@/components/site/icons";
import { TopicArt } from "@/components/topics/topic-art";
import { TopicIcon } from "@/components/topics/topic-icon";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageWorthIndexing } from "@/lib/quotes/indexing";
import { parsePageParam } from "@/lib/quotes/paging";
import { presentQuote } from "@/lib/quotes/present";
import { loadTopic } from "@/lib/quotes/topics";
import { pickLocalized } from "@/lib/quotes/types";
import { isQuoteTheme } from "@/lib/quotes/types";
import { collectionJsonLd, topicMetadata, topicsBreadcrumbJsonLd } from "@/lib/seo";
import { localePath, topicPath } from "@/lib/site";

export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/topics/[theme]">): Promise<Metadata> {
  const { lang, theme } = await params;
  if (!isLocale(lang) || !isQuoteTheme(theme)) return {};
  const number = parsePageParam((await searchParams).page);
  const topic = await loadTopic(theme, undefined, number);
  if (topic === null) return {};
  const first = topic.quotes[0];
  return topicMetadata(
    lang,
    await getMessages(lang),
    theme,
    pageWorthIndexing(topic.quotes, number),
    { slug: theme, name: topic.name, description: topic.description, category: topic.category },
    { quote: first ? presentQuote(first, lang).text : undefined, pageNumber: number },
  );
}

/**
 * One topic and its quotes. The route accepts any word, so the proxy is what answers 404 for a
 * topic that does not exist (it rewrites the address to the site's own 404 page); the check below
 * is only a safety net, because `notFound()` from here would give a bare error page, not the site's.
 */
export default async function TopicPage({ params, searchParams }: PageProps<"/[lang]/topics/[theme]">) {
  const { lang, theme } = await params;
  if (!isLocale(lang) || !isQuoteTheme(theme)) notFound();
  const number = parsePageParam((await searchParams).page);

  const messages = await getMessages(lang);
  const { topics, demo } = messages;
  const topic = await loadTopic(theme, undefined, number);
  if (topic === null) notFound();
  // A page past the end of the list is an address that does not exist, not an empty page.
  if (number > 1 && topic.quotes.length === 0) notFound();
  const { quotes } = topic;
  const views = quotes.map((quote) => presentQuote(quote, lang));

  return (
    <section aria-labelledby="topic-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-16">
        <a
          href={localePath(lang, "/topics")}
          className="inline-flex min-h-11 items-center gap-2 text-base text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          <ArrowIcon width={18} height={18} className="rotate-180 rtl:rotate-0" />
          {topics.back}
        </a>

        <div className="mt-3 flex items-start gap-5 sm:mt-6 sm:gap-8">
          <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-sm border border-line sm:h-44 sm:w-44">
            <TopicArt slug={theme} category={topic.category} />
            <TopicIcon theme={theme} width={40} height={40} className="absolute inset-0 m-auto text-white/90 drop-shadow" />
          </div>
          <div className="min-w-0 flex-1">
            <h1
              id="topic-title"
              className="min-w-0 text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
            >
              {pickLocalized(topic.name, lang)}
            </h1>
            <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-4 sm:text-xl sm:leading-relaxed">
              {pickLocalized(topic.description, lang)}
            </p>
          </div>
        </div>
        {quotes.some((quote) => quote.isDemo) ? <DemoNote badge={demo.badge}>{topics.demoNotice}</DemoNote> : null}

        {views.length > 0 ? (
          // A single column of quotes between hairlines: it reads like a list whatever the count.
          <div className="mt-10 max-w-3xl divide-y divide-line border border-line sm:mt-14">
            {views.map((view) => (
              <QuoteBlock
                key={view.id}
                view={view}
                locale={lang}
                messages={messages}
                topicLink={false}
                themeNames={{ [theme]: topic.name }}
              />
            ))}
          </div>
        ) : (
          <p className="mt-10 max-w-2xl text-lg text-muted">{topics.empty}</p>
        )}

        <Pager locale={lang} page={topicPath(theme)} number={number} hasMore={topic.hasMore} messages={messages} />
      </div>

      <JsonLd
        data={[
          topicsBreadcrumbJsonLd(lang, messages, theme, {
            slug: theme,
            name: topic.name,
            description: topic.description,
            category: topic.category,
          }),
          ...(quotes.some((quote) => !quote.isDemo)
            ? [
                collectionJsonLd(lang, {
                  page: topicPath(theme),
                  number,
                  name: pickLocalized(topic.name, lang),
                  description: pickLocalized(topic.description, lang),
                  quoteIds: quotes.filter((quote) => !quote.isDemo).map((quote) => quote.id),
                  about: { "@type": "Thing", name: pickLocalized(topic.name, lang) },
                }),
              ]
            : []),
        ]}
      />
    </section>
  );
}
