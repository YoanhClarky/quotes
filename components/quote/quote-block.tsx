import { LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { formatOrdinal, interpolate, textDirection, wrapQuote } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";

/**
 * One quote, set as a page of a book: the text large, then who said it and where, then the
 * original wording when the text above is a translation.
 *
 * `data-nosnippet` keeps search engines from quoting demo text in a result: it is sample content.
 */
export function QuoteBlock({
  view,
  index,
  locale,
  messages,
}: {
  view: QuoteView;
  index: number;
  locale: Locale;
  messages: Messages;
}) {
  const { demo, themes } = messages;
  // The punctuation around the topic belongs to the language ("Topic: x", "Sujet : x", "主题：x").
  const [topicBefore, topicAfter] = demo.topicLine.split("{topic}");

  return (
    <figure data-nosnippet className="flex h-full flex-col bg-bg px-6 py-9 sm:px-10">
      <div className="flex items-center justify-between gap-4 text-xs text-muted">
        <span className="font-semibold text-accent" aria-hidden="true">
          {formatOrdinal(index + 1, locale)}
        </span>
        <span>
          {topicBefore}
          <span className="font-medium text-fg">{themes[view.theme]}</span>
          {topicAfter}
        </span>
      </div>

      <blockquote
        lang={view.textLang}
        dir={view.textLang === LOCALE_INFO[locale].htmlLang ? undefined : textDirection(view.textLang)}
        className="mt-8 text-pretty font-serif text-[clamp(1.55rem,3vw,2.25rem)] leading-[1.28]"
      >
        {wrapQuote(view.text, locale)}
      </blockquote>

      <figcaption className="mt-8 border-t border-line pt-5">
        <p className="font-semibold">{view.author}</p>
        {view.source ? <p className="text-sm text-muted">{view.source}</p> : null}
      </figcaption>

      {view.original ? (
        <div className="mt-6">
          <p className="text-xs text-muted">{interpolate(demo.originalIn, { language: view.original.languageName })}</p>
          <p
            lang={view.original.lang}
            dir={textDirection(view.original.lang)}
            className="mt-1.5 font-serif text-lg leading-snug text-muted"
          >
            {view.original.text}
          </p>
        </div>
      ) : null}

      <p className="mt-auto pt-8 text-xs text-muted">{interpolate(demo.addedOn, { date: view.addedOn })}</p>
    </figure>
  );
}
