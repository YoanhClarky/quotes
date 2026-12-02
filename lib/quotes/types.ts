import type { Locale } from "../i18n/config.ts";

/** The topics a quote can have. Each one needs a label in every dictionary (`themes` in messages/en.ts). */
export const QUOTE_THEMES = ["mind", "ethics"] as const;
export type QuoteTheme = (typeof QUOTE_THEMES)[number];

export function isQuoteTheme(value: unknown): value is QuoteTheme {
  return typeof value === "string" && (QUOTE_THEMES as readonly string[]).includes(value);
}

export type QuoteStatus = "draft" | "published" | "archived";

/** A name or title written in English, with the translations that exist. */
export type LocalizedText = { en: string } & Partial<Record<Locale, string>>;

export function pickLocalized(value: LocalizedText, locale: Locale): string {
  return value[locale] ?? value.en;
}

/**
 * Who said or wrote a quote. The `slug` is readable on purpose (`seneca`): it is in the address of
 * the author's page, which is meant to be found and shared, unlike a quote's id, which is random so
 * that quotes cannot be counted through.
 */
export interface Author {
  slug: string;
  name: LocalizedText;
  /** When they lived, as a short phrase in each language ("551 to 479 BC"): eras are written differently everywhere. */
  years: LocalizedText;
  /** One sentence on who they were. */
  description: LocalizedText;
}

/** Lowercase words joined by single hyphens, at most 60 characters. */
export const AUTHOR_SLUG_PATTERN = /^(?=.{1,60}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * A quote, in the shape the future database will have. Only `published` quotes are ever shown or
 * returned by the API.
 */
export interface Quote {
  /** Opaque and random (see QUOTE_ID_PATTERN): never a counter, so ids cannot be enumerated. */
  id: string;
  /** The text in its original language. */
  text: string;
  /** BCP 47 code of the original language, which may not be one of the site's languages ("la", "lzh"). */
  originalLanguage: string;
  author: Author;
  theme: QuoteTheme;
  /** Translations that exist, by site language. */
  translations: Partial<Record<Locale, string>>;
  source: { title: LocalizedText; reference?: string } | null;
  /** Calendar date, "YYYY-MM-DD". */
  addedAt: string;
  status: QuoteStatus;
  /** Sample content, shown with a label and kept out of structured data. */
  isDemo: boolean;
}

export const QUOTE_ID_PATTERN = /^q_[a-z0-9]{10}$/;

/** What the API returns: no internal status, and the demo flag under a public name. */
export interface PublicQuote {
  id: string;
  text: string;
  originalLanguage: string;
  author: Pick<Author, "slug" | "name">;
  theme: QuoteTheme;
  translations: Partial<Record<Locale, string>>;
  source: Quote["source"];
  addedAt: string;
  demo: boolean;
}

export function toPublicQuote(quote: Quote): PublicQuote {
  return {
    id: quote.id,
    text: quote.text,
    originalLanguage: quote.originalLanguage,
    author: { slug: quote.author.slug, name: quote.author.name },
    theme: quote.theme,
    translations: quote.translations,
    source: quote.source,
    addedAt: quote.addedAt,
    demo: quote.isDemo,
  };
}
