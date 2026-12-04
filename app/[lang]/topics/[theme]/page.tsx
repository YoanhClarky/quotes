import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DemoNote } from "@/components/quote/demo-note";
import { QuoteBlock } from "@/components/quote/quote-block";
import { ArrowIcon } from "@/components/site/icons";
import { TopicIcon } from "@/components/topics/topic-icon";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { presentQuote } from "@/lib/quotes/present";
import { holdsRealQuotes, loadTopic } from "@/lib/quotes/topics";
import { pickLocalized } from "@/lib/quotes/types";
import { isQuoteTheme } from "@/lib/quotes/types";
import { topicMetadata, topicsBreadcrumbJsonLd } from "@/lib/seo";
import { localePath } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/topics/[theme]">): Promise<Metadata> {
  const { lang, theme } = await params;
  if (!isLocale(lang) || !isQuoteTheme(theme)) return {};
  const topic = await loadTopic(theme);
  if (topic === null) return {};
  return topicMetadata(
    lang,
    await getMessages(lang),
    theme,
    holdsRealQuotes(topic.quotes),
    { slug: theme, name: topic.name, description: topic.description, category: topic.category },
  );
}

/**
 * One topic and its quotes. The route accepts any word, so the proxy is what answers 404 for a
 * topic that does not exist (it rewrites the address to the site's own 404 page); the check below
 * is only a safety net, because `notFound()` from here would give a bare error page, not the site's.
 */
export default async function TopicPage({ params }: PageProps<"/[lang]/topics/[theme]">) {
  const { lang, theme } = await params;
  if (!isLocale(lang) || !isQuoteTheme(theme)) notFound();

  const messages = await getMessages(lang);
  const { topics, demo } = messages;
  const topic = await loadTopic(theme);
  if (topic === null) notFound();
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

        <div className="mt-3 flex items-center gap-4 sm:mt-6">
          <TopicIcon theme={theme} width={36} height={36} className="shrink-0 text-accent" />
          <h1
            id="topic-title"
            className="min-w-0 text-balance font-serif text-[clamp(2rem,5vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
          >
            {pickLocalized(topic.name, lang)}
          </h1>
        </div>
        <p className="mt-3 max-w-2xl text-pretty text-lg leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">
          {pickLocalized(topic.description, lang)}
        </p>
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
      </div>

      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(
            topicsBreadcrumbJsonLd(lang, messages, theme, {
              slug: theme,
              name: topic.name,
              description: topic.description,
              category: topic.category,
            }),
          ).replace(/</g, "\\u003c"),
        }}
      />
    </section>
  );
}
