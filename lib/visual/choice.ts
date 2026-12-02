import { LOCALES, LOCALE_INFO, type Locale } from "../i18n/config.ts";
import { textDirection } from "../i18n/format.ts";
import { pickLocalized, type PublicQuote } from "../quotes/types.ts";

/** Which version of a quote to put on the image: its original wording, or a translation. */
export type TextChoice = "original" | Locale;

export function isTextChoice(value: unknown): value is TextChoice {
  return value === "original" || (typeof value === "string" && (LOCALES as readonly string[]).includes(value));
}

export interface VisualText {
  text: string;
  /** Language of `text`, for choosing fonts and breaking lines. */
  lang: string;
  dir: "ltr" | "rtl";
  /** Whose quotation marks to put around it. */
  marksLocale: Locale;
  /** The language of the author's and the source's names under it. */
  creditLocale: Locale;
}

/** The site language whose quotation marks suit an original text: its own, else the English ones. */
function marksFor(lang: string): Locale {
  const match = LOCALES.find((locale) => lang === locale || lang.startsWith(`${locale}-`));
  return match ?? "en";
}

/**
 * The text for a choice. A translation that is missing falls back to the English one, then to the
 * original, so the creator never draws an empty image.
 */
export function resolveVisualText(quote: PublicQuote, choice: TextChoice, uiLocale: Locale): VisualText {
  if (choice !== "original") {
    const translated = quote.translations[choice] ?? quote.translations.en;
    if (translated !== undefined) {
      const language: Locale = quote.translations[choice] !== undefined ? choice : "en";
      return {
        text: translated,
        lang: LOCALE_INFO[language].htmlLang,
        dir: LOCALE_INFO[language].dir,
        marksLocale: language,
        creditLocale: choice,
      };
    }
  }
  return {
    text: quote.text,
    lang: quote.originalLanguage,
    dir: textDirection(quote.originalLanguage),
    marksLocale: marksFor(quote.originalLanguage),
    creditLocale: uiLocale,
  };
}

/** The choices a quote offers: its original first, then every language it has a translation in. */
export function availableTextChoices(quote: PublicQuote): TextChoice[] {
  return ["original", ...LOCALES.filter((locale) => quote.translations[locale] !== undefined)];
}

/** The author and the source as they read in a language. */
export function creditFor(quote: PublicQuote, locale: Locale): { author: string; source: string | null } {
  const source = quote.source
    ? [pickLocalized(quote.source.title, locale), quote.source.reference].filter(Boolean).join(" ")
    : null;
  return { author: pickLocalized(quote.author.name, locale), source };
}
