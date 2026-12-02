import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ArrowIcon } from "@/components/site/icons";
import { TopicIcon } from "@/components/topics/topic-icon";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { holdsRealQuotes, loadTopics } from "@/lib/quotes/topics";
import { topicsBreadcrumbJsonLd, topicsMetadata } from "@/lib/seo";
import { localePath, topicPath } from "@/lib/site";

/** Whether any topic holds a real quote: until then the page asks search engines to leave it out. */
async function hasRealContent(): Promise<boolean> {
  return (await loadTopics()).some((topic) => holdsRealQuotes(topic.quotes));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/topics">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return topicsMetadata(lang, await getMessages(lang), await hasRealContent());
}

/** The list of topics. A topic with no published quote is not listed: its page would be empty. */
export default async function TopicsPage({ params }: PageProps<"/[lang]/topics">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { topics, themes, demo } = messages;
  const available = await loadTopics();
  const onlyDemo = !available.some((topic) => holdsRealQuotes(topic.quotes));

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
        {onlyDemo ? (
          <p className="mt-5 flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 text-base text-muted">
            <span className="badge">{demo.badge}</span>
            <span className="min-w-0">{topics.demoNotice}</span>
          </p>
        ) : null}

        {/* Rows separated by hairlines, not cards: the whole row is the link, a comfortable target on a phone. */}
        <ul aria-label={topics.listLabel} className="mt-10 max-w-3xl divide-y divide-line border-y border-line sm:mt-14">
          {available.map(({ theme }) => (
            <li key={theme}>
              <a
                href={localePath(lang, topicPath(theme))}
                className="group -mx-3 flex items-center gap-4 px-3 py-6 hover:bg-sunken sm:gap-6 sm:py-8"
              >
                <TopicIcon theme={theme} width={28} height={28} className="shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block font-serif text-2xl leading-tight sm:text-3xl">{themes[theme]}</span>
                  <span className="mt-1.5 block text-base leading-snug text-muted">{topics.descriptions[theme]}</span>
                </span>
                <ArrowIcon width={22} height={22} className="shrink-0 text-muted group-hover:text-accent rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>

        <p className="mt-8 max-w-2xl text-base text-muted">{topics.note}</p>
      </div>

      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(topicsBreadcrumbJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
