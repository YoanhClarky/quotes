import { LOCALE_INFO, type Locale } from "../i18n/config.ts";
import { formatDate, languageName } from "../i18n/format.ts";
import { pickLocalized, type Quote } from "./types.ts";

export interface QuoteView {
  id: string;
  /** The text to read, in the visitor's language when a translation exists. */
  text: string;
  /** Language of `text`, for the `lang` attribute. */
  textLang: string;
  author: string;
  /** For the link to the author's page. */
  authorSlug: string;
  /** "Letters to Lucilius 13.4", or null. */
  source: string | null;
  theme: Quote["theme"];
  /** Present when `text` is a translation: the original wording to show beside it. */
  original: { text: string; lang: string; languageName: string } | null;
  addedOn: string;
  isDemo: boolean;
}

/** "fr" and "fr-CA" are the language fr; "est" (Estonian) is not "es". */
function isSameLanguage(tag: string, locale: Locale): boolean {
  return tag === locale || tag.startsWith(`${locale}-`);
}

/**
 * Picks the text to show for a locale: its translation, else the original when it is already in that
 * language, else the English translation, else the original.
 */
export function displayText(quote: Quote, locale: Locale): { text: string; textLang: string } {
  const translated = quote.translations[locale];
  const english = quote.translations.en;
  if (translated !== undefined) return { text: translated, textLang: LOCALE_INFO[locale].htmlLang };
  if (!isSameLanguage(quote.originalLanguage, locale) && english !== undefined) return { text: english, textLang: "en" };
  return { text: quote.text, textLang: quote.originalLanguage };
}

/** Everything a quote block shows, for a locale. */
export function presentQuote(quote: Quote, locale: Locale): QuoteView {
  const { text, textLang } = displayText(quote, locale);
  const isOriginal = text === quote.text;
  const source = quote.source
    ? [pickLocalized(quote.source.title, locale), quote.source.reference].filter(Boolean).join(" ")
    : null;

  return {
    id: quote.id,
    text,
    textLang,
    author: pickLocalized(quote.author.name, locale),
    authorSlug: quote.author.slug,
    source,
    theme: quote.theme,
    original: isOriginal
      ? null
      : { text: quote.text, lang: quote.originalLanguage, languageName: languageName(quote.originalLanguage, locale) },
    addedOn: formatDate(quote.addedAt, locale),
    isDemo: quote.isDemo,
  };
}
