import { LOCALE_INFO, type Locale } from "./config.ts";

/**
 * Quotation marks, by language. French also wants a no-break space inside the guillemets, and the
 * dictionaries carry their own no-break space before `:` `;` `?` `!` in French.
 */
const QUOTE_MARKS: Record<Locale, readonly [string, string]> = {
  en: ["“", "”"],
  fr: ["« ", " »"],
  es: ["«", "»"],
  pt: ["“", "”"],
  de: ["„", "“"],
  it: ["«", "»"],
  // The guillemets are mirrored by the bidirectional algorithm, so they face the right way in Arabic.
  ar: ["«", "»"],
  zh: ["“", "”"],
};

export function quoteMarks(locale: Locale): readonly [string, string] {
  return QUOTE_MARKS[locale];
}

export function wrapQuote(text: string, locale: Locale): string {
  const [open, close] = QUOTE_MARKS[locale];
  return `${open}${text}${close}`;
}

/** A calendar date such as "2026-12-02", written for the locale. Read as UTC so the day never shifts. */
export function formatDate(isoDate: string, locale: Locale): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat(LOCALE_INFO[locale].intl, { dateStyle: "long", timeZone: "UTC" }).format(date);
}

/** A localized item count with a leading plus sign. */
export function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(LOCALE_INFO[locale].intl, { signDisplay: "always", maximumFractionDigits: 0 }).format(value);
}

/**
 * Names of languages that some engines' locale data lacks. ICU is not the same everywhere: Node
 * names "lzh" in French, Chrome answers with the bare code. A name that differs between the server
 * and the browser makes React report a hydration mismatch wherever a client component prints it, so
 * these are written down and win over ICU: the same text comes out everywhere. Add a language here
 * when a quote is added in it and any engine is missing its name.
 */
const WRITTEN_NAMES: Record<string, Record<Locale, string>> = {
  lzh: {
    en: "Literary Chinese",
    fr: "chinois littéraire",
    es: "chino clásico",
    pt: "chinês clássico",
    de: "Klassisches Chinesisch",
    it: "cinese classico",
    ar: "الصينية الكلاسيكية",
    zh: "文言文",
  },
};

/**
 * The name of a language (for example "la" or "lzh") in the visitor's language. A written name (see
 * WRITTEN_NAMES) comes first. Otherwise ICU is asked; when it has no name for the language in the
 * visitor's (it returns the bare code), English is used rather than the code, and the code only as
 * a last resort.
 */
export function languageName(code: string, locale: Locale): string {
  const written = WRITTEN_NAMES[code.toLowerCase()]?.[locale];
  if (written) return written;
  for (const tag of [LOCALE_INFO[locale].intl, "en"]) {
    try {
      const name = new Intl.DisplayNames([tag], { type: "language" }).of(code);
      if (name && name.toLowerCase() !== code.toLowerCase()) return name;
    } catch {
      // An invalid code: try the next language, then give the code back.
    }
  }
  return code;
}

const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur", "ps", "sd", "yi", "dv", "ug"]);

/** The writing direction of a language tag. An original text can run the other way from the page around it. */
export function textDirection(languageTag: string): "ltr" | "rtl" {
  return RTL_LANGUAGES.has(languageTag.toLowerCase().split("-")[0]) ? "rtl" : "ltr";
}

/** A whole number written with the digits of the locale, padded to two places ("01"). */
export function formatOrdinal(value: number, locale: Locale): string {
  return new Intl.NumberFormat(LOCALE_INFO[locale].intl, { minimumIntegerDigits: 2, useGrouping: false }).format(value);
}

/** Replaces `{name}` placeholders. A placeholder with no value is left as written, never dropped. */
export function interpolate(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
