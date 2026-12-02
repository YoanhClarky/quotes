import { DEFAULT_LOCALE, isLocale, type Locale } from "./config.ts";

/** An `Accept-Language` header comes from the visitor: read a bounded part of it, never all of it. */
const MAX_HEADER_LENGTH = 400;
const MAX_ENTRIES = 24;

export interface LanguagePreference {
  tag: string;
  q: number;
}

/** The entries of an `Accept-Language` header, best first. Malformed entries are skipped. */
export function parseAcceptLanguage(header: string | null | undefined): LanguagePreference[] {
  if (!header) return [];
  const entries: LanguagePreference[] = [];
  const parts = header.slice(0, MAX_HEADER_LENGTH).split(",").slice(0, MAX_ENTRIES);
  parts.forEach((part) => {
    const [rawTag, ...params] = part.trim().split(";");
    const tag = rawTag.trim().toLowerCase();
    if (!/^[a-z]{1,8}(-[a-z0-9]{1,8})*$/.test(tag)) return; // also drops "*"
    let q = 1;
    for (const param of params) {
      const match = /^\s*q\s*=\s*(\d(?:\.\d{0,3})?)\s*$/i.exec(param);
      if (match) q = Number(match[1]);
    }
    if (q > 0 && q <= 1) entries.push({ tag, q });
  });
  // Array.prototype.sort is stable: equal weights keep the order the browser wrote.
  return entries.sort((a, b) => b.q - a.q);
}

/** The supported locale for one language tag: `fr-CA` gives fr, any `zh-*` gives zh. */
export function matchLocale(tag: string): Locale | null {
  const language = tag.toLowerCase().split("-")[0];
  return isLocale(language) ? language : null;
}

/** The best supported locale for an `Accept-Language` header, or the default. */
export function negotiateLocale(header: string | null | undefined): Locale {
  for (const { tag } of parseAcceptLanguage(header)) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/**
 * The locale to open when a visitor arrives on `/`: the language they chose by hand (cookie),
 * else the language of their browser, else English.
 */
export function entryLocale(cookieValue: string | undefined, acceptLanguage: string | null | undefined): Locale {
  if (isLocale(cookieValue)) return cookieValue;
  return negotiateLocale(acceptLanguage);
}
