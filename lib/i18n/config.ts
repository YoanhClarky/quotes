/**
 * The languages of the site. English is the reference: every other dictionary must have exactly
 * the keys of `messages/en.ts` (the compiler and lib/i18n/messages.test.ts both check it).
 *
 * To add a language: add its code here, a `LOCALE_INFO` entry, a `messages/<code>.ts` file and a
 * line in `lib/i18n/messages.ts`. Nothing else in the app needs to change.
 *
 * Plain TypeScript with no framework import, so Node's test runner can load it.
 */
export const LOCALES = ["en", "fr", "es", "pt", "de", "it", "ar", "zh"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

/** Cookie that remembers a language chosen by hand. Read by the proxy on `/` only. */
export const LOCALE_COOKIE = "quotes_locale";
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

/** Request header the proxy sets so the root layout can write `<html lang dir>`. */
export const LOCALE_HEADER = "x-quotes-locale";

export interface LocaleInfo {
  code: Locale;
  /** Value for `<html lang>` and for `hreflang`. */
  htmlLang: string;
  /** Tag handed to `Intl` for dates and language names. */
  intl: string;
  /** Value for `og:locale`. */
  ogLocale: string;
  dir: "ltr" | "rtl";
  /** The language's own name, never translated: a visitor must recognise it. */
  name: string;
}

export const LOCALE_INFO: Record<Locale, LocaleInfo> = {
  en: { code: "en", htmlLang: "en", intl: "en", ogLocale: "en_US", dir: "ltr", name: "English" },
  fr: { code: "fr", htmlLang: "fr", intl: "fr", ogLocale: "fr_FR", dir: "ltr", name: "Français" },
  es: { code: "es", htmlLang: "es", intl: "es", ogLocale: "es_ES", dir: "ltr", name: "Español" },
  // Brazilian Portuguese is only a hint for og:locale (the larger audience); the copy is neutral.
  pt: { code: "pt", htmlLang: "pt", intl: "pt", ogLocale: "pt_BR", dir: "ltr", name: "Português" },
  de: { code: "de", htmlLang: "de", intl: "de", ogLocale: "de_DE", dir: "ltr", name: "Deutsch" },
  it: { code: "it", htmlLang: "it", intl: "it", ogLocale: "it_IT", dir: "ltr", name: "Italiano" },
  ar: { code: "ar", htmlLang: "ar", intl: "ar", ogLocale: "ar_AR", dir: "rtl", name: "العربية" },
  // Simplified Chinese: the URL says `zh`, the markup says `zh-Hans` so engines know the script.
  zh: { code: "zh", htmlLang: "zh-Hans", intl: "zh-Hans", ogLocale: "zh_CN", dir: "ltr", name: "简体中文" },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** The locale for a header value, English when it is missing or unknown. */
export function parseLocale(value: string | null | undefined): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
