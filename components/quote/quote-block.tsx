import { AuthorAvatar } from "@/components/author/avatar";
import { ArrowIcon } from "@/components/site/icons";
import { LogoMark } from "@/components/site/logo";
import { LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { interpolate, textDirection, wrapQuote } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";
import { pickLocalized, type LocalizedText } from "@/lib/quotes/types";
import { authorPath, localePath, quotePath, topicPath } from "@/lib/site";

import { SourceNote } from "./source-note";

/**
 * One quote, set as a page of a book: the text large, then who said it and where, then the
 * original wording when the text above is a translation.
 *
 * `data-nosnippet` keeps search engines from quoting demo text in a result: it is sample content.
 * A real quote has none: its words are what a search result is meant to show.
 *
 * The topic and the author are links to their pages (`topicLink={false}` and `authorLink={false}` on
 * the page of that very topic or author, where they would link to themselves), the author's face (or monogram) sits beside
 * the name wherever the name is a link, and links to the same page, where the credit of the portrait is; the quote has a page
 * of its own (`permalink={false}` on that page) and leads to the visual creator, opened on it.
 */
export function QuoteBlock({
  view,
  locale,
  messages,
  topicLink = true,
  authorLink = true,
  permalink = true,
  themeNames,
}: {
  view: QuoteView;
  locale: Locale;
  messages: Messages;
  topicLink?: boolean;
  authorLink?: boolean;
  permalink?: boolean;
  themeNames?: Readonly<Record<string, LocalizedText>>;
}) {
  const { demo } = messages;
  const themes: Record<string, string> = messages.themes;
  // The punctuation around the topic belongs to the language ("Topic: x", "Sujet : x", "主题：x").
  const [topicBefore, topicAfter] = demo.topicLine.split("{topic}");

  return (
    <figure data-nosnippet={view.isDemo ? true : undefined} className="flex h-full min-w-0 flex-col bg-bg px-6 py-9 sm:px-10 sm:py-11">
      <div className="flex items-center justify-between gap-4 text-sm text-muted">
        <LogoMark className="h-6 w-6 text-accent" />
        <span>
          {topicBefore}
          {topicLink ? (
            <a
              href={localePath(locale, topicPath(view.theme))}
              className="-my-2 inline-block py-2 font-medium text-fg underline decoration-line underline-offset-4 hover:decoration-fg"
            >
              {themeNames?.[view.theme] ? pickLocalized(themeNames[view.theme], locale) : themes[view.theme] ?? view.theme}
            </a>
          ) : (
            <span className="font-medium text-fg">{themeNames?.[view.theme] ? pickLocalized(themeNames[view.theme], locale) : themes[view.theme] ?? view.theme}</span>
          )}
          {topicAfter}
        </span>
      </div>

      <blockquote
        lang={view.textLang}
        dir={view.textLang === LOCALE_INFO[locale].htmlLang ? undefined : textDirection(view.textLang)}
        className="mt-8 text-pretty font-serif text-[clamp(1.7rem,3.1vw,2.5rem)] leading-[1.25]"
      >
        {wrapQuote(view.text, locale)}
      </blockquote>

      <figcaption className="mt-8 border-t border-line pt-5 [overflow-wrap:anywhere]">
        <div className="flex items-start gap-4">
          {authorLink ? (
            // The picture is a second way to the same page for the mouse: the name is the link for the keyboard and for screen readers.
            <a href={localePath(locale, authorPath(view.authorSlug))} tabIndex={-1} aria-hidden="true">
              <AuthorAvatar slug={view.authorSlug} name={view.author} locale={locale} size="md" />
            </a>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold">
              {authorLink ? (
                <a
                  href={localePath(locale, authorPath(view.authorSlug))}
                  className="-my-1 inline-block py-1 underline decoration-line underline-offset-4 hover:decoration-fg"
                >
                  {view.author}
                </a>
              ) : (
                view.author
              )}
            </p>
            {view.source ? <SourceNote text={view.source} readAll={demo.readAll} readLess={demo.readLess} /> : null}
          </div>
        </div>
      </figcaption>

      {view.original ? (
        <div className="mt-6">
          <p className="text-sm text-muted">{interpolate(demo.originalIn, { language: view.original.languageName })}</p>
          <p
            lang={view.original.lang}
            dir={textDirection(view.original.lang)}
            className="mt-1.5 font-serif text-xl leading-snug text-muted"
          >
            {view.original.text}
          </p>
        </div>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-1 pt-8 text-sm text-muted">
        <p>{interpolate(demo.addedOn, { date: view.addedOn })}</p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          {permalink ? (
            <a
              href={localePath(locale, quotePath(view.id))}
              className="inline-flex min-h-11 items-center font-medium text-fg underline-offset-4 hover:text-accent hover:underline"
            >
              {demo.openQuote}
            </a>
          ) : null}
          <a
            href={`${localePath(locale, "/create")}?quote=${view.id}`}
            className="inline-flex min-h-11 items-center gap-1.5 font-medium text-fg underline-offset-4 hover:text-accent hover:underline"
          >
            {demo.createFrom}
            <ArrowIcon width={16} height={16} className="rtl:-scale-x-100" />
          </a>
        </div>
      </div>
    </figure>
  );
}
