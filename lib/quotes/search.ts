import type { Locale } from "../i18n/config.ts";
import { getQuoteRepository, type QuoteRepository } from "./repository.ts";
import { displayText } from "./present.ts";
import type { Author, LocalizedText, Quote, Theme } from "./types.ts";

/**
 * Search: what a visitor types, folded so that case, accents and ligatures do not matter, then looked for in the
 * quotes, the authors and the topics of the library. Everything here is pure (the matching takes the library as
 * an argument) so it is tested without a database; `loadSearchCorpus` is the one place that reads it.
 */

/** The longest search that is looked at: anything past it is cut, like a made-up address that is too long. */
export const MAX_QUERY_LENGTH = 80;
/** The most words of a search that count. Every one of them has to be found, so a long list only slows things down. */
export const MAX_TERMS = 6;
/** How many authors or topics one search shows (the quotes are paged). */
export const GROUP_LIMIT = 8;

const FOLDED: Record<string, string> = { ß: "ss", œ: "oe", æ: "ae", ø: "o", đ: "d", ł: "l", ð: "d", þ: "th", ı: "i" };

/**
 * A text as it is compared: lower case, without accents or other marks, ligatures spelled out, the Arabic
 * forms of alef and the final yeh unified, curly apostrophes straight, one space between words.
 * "Œuvres", "ŒUVRES" and "oeuvres" are the same word; so are "Sénèque" and "seneque".
 */
export function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[ßœæøđłðþı]/g, (letter) => FOLDED[letter] ?? letter)
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const IDEOGRAPH = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

export interface SearchQuery {
  /** What was typed, cleaned: one space between words, cut at MAX_QUERY_LENGTH. It is what the page gives back in the box. */
  text: string;
  /** The words that count, folded, each at least two characters (one is enough for a Chinese, Japanese or Korean character). */
  terms: string[];
}

/**
 * The search a request asks for, or null when there is nothing to look for: no `q`, only spaces, or no word long
 * enough to mean something ("a", "?"). A repeated parameter (`?q=a&q=b`) is the first one.
 */
export function parseSearchQuery(raw: string | string[] | undefined): SearchQuery | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/gu, " ").trim().slice(0, MAX_QUERY_LENGTH).trim();
  if (text === "") return null;
  const terms: string[] = [];
  for (const word of fold(text).split(" ")) {
    const long = [...word].length >= 2 || IDEOGRAPH.test(word);
    if (long && !terms.includes(word) && terms.length < MAX_TERMS) terms.push(word);
  }
  return terms.length === 0 ? null : { text, terms };
}

/** A folded text as plain words: punctuation becomes a space, so "anger, then love" holds the words "anger then" side by side. */
function plain(text: string): string {
  return ` ${text.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

/** Whether `term` is a whole word of `text` (both folded). A Chinese, Japanese or Korean term is never cut out of a word: those scripts have no spaces. */
function isWholeWord(text: string, term: string): boolean {
  if (IDEOGRAPH.test(term)) return text.includes(term);
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    const before = at === 0 ? "" : (text[at - 1] ?? "");
    const after = text[at + term.length] ?? "";
    if (!LETTER_OR_NUMBER.test(before) && !LETTER_OR_NUMBER.test(after)) return true;
  }
  return false;
}

/** How well `term` is found in `text`: 0 when it is not, `whole` for a whole word, `part` inside a longer word. */
function found(text: string, term: string, whole: number, part: number): number {
  if (!text.includes(term)) return 0;
  return isWholeWord(text, term) ? whole : part;
}

/** The library as search reads it. */
export interface SearchCorpus {
  quotes: Quote[];
  themes: Theme[];
}

export interface SearchResults {
  quotes: { items: Quote[]; total: number; hasMore: boolean };
  /** Authors who hold at least one quote, first page of results only. */
  authors: { items: Array<{ author: Author; quoteCount: number }>; total: number };
  /** Topics that hold at least one quote, first page of results only. */
  themes: { items: Array<{ theme: Theme; quoteCount: number }>; total: number };
}

/**
 * A folded field, worked out once per object and kept as long as the object lives: the library is read once for
 * half a minute (see loadSearchCorpus), and folding every quote again for every search would be most of the cost.
 */
const folded = new WeakMap<object, Map<string, string>>();
function memo(owner: object, slot: string, make: () => string): string {
  let slots = folded.get(owner);
  if (slots === undefined) folded.set(owner, (slots = new Map()));
  let value = slots.get(slot);
  if (value === undefined) slots.set(slot, (value = make()));
  return value;
}

/** Every name a person or topic has, in every language that has one: a search in French finds "Tolstoy" and "Tolstoï". */
function names(value: LocalizedText): string {
  return memo(value, "names", () => fold(Object.values(value).join(" ")));
}

/**
 * The quotes, authors and topics that hold every word of the search, best first. A word is looked for in the text
 * the visitor reads (their language, else English, else the original), in the original wording, in the name of the
 * author, in the name of the topic and in the title of the source: a search for "seneca anger" finds the quotes by
 * Seneca that speak of anger. Whole words beat parts of words, the text beats the rest, and a quote that holds the
 * words side by side in the order typed comes first. Ties go to the newest quote, so the order is the same on
 * every visit.
 */
export function searchCorpus(
  corpus: SearchCorpus,
  query: SearchQuery,
  { locale, page, pageSize }: { locale: Locale; page: number; pageSize: number },
): SearchResults {
  const phrase = query.terms.length > 1 ? query.terms.join(" ") : null;
  const themeNames = new Map<string, string>();
  for (const theme of corpus.themes) themeNames.set(theme.slug, names(theme.name));

  const scored: Array<{ quote: Quote; score: number }> = [];
  const authorTotals = new Map<string, { author: Author; quoteCount: number; score: number }>();
  const themeTotals = new Map<string, number>();

  for (const quote of corpus.quotes) {
    if (quote.status !== "published") continue;
    themeTotals.set(quote.theme, (themeTotals.get(quote.theme) ?? 0) + 1);
    const known = authorTotals.get(quote.author.slug);
    if (known === undefined) authorTotals.set(quote.author.slug, { author: quote.author, quoteCount: 1, score: 0 });
    else known.quoteCount++;

    const shown = memo(quote, `shown:${locale}`, () => fold(displayText(quote, locale).text));
    const original = memo(quote, "original", () => fold(quote.text));
    const author = names(quote.author.name);
    const theme = themeNames.get(quote.theme) ?? fold(quote.theme.replace(/-/g, " "));
    const source = quote.source ? names(quote.source.title) : "";

    let score = 0;
    if (phrase !== null) {
      const side = ` ${phrase} `;
      const inShown = memo(quote, `plain-shown:${locale}`, () => plain(shown)).includes(side);
      if (inShown || memo(quote, "plain-original", () => plain(original)).includes(side)) score = 20;
    }
    let every = true;
    for (const term of query.terms) {
      const best = Math.max(
        found(shown, term, 10, 5),
        found(original, term, 6, 3),
        found(author, term, 8, 4),
        found(theme, term, 6, 3),
        found(source, term, 3, 1),
      );
      if (best === 0) {
        every = false;
        break;
      }
      score += best;
    }
    if (every) scored.push({ quote, score });
  }

  scored.sort((a, b) => b.score - a.score || (a.quote.addedAt < b.quote.addedAt ? 1 : a.quote.addedAt > b.quote.addedAt ? -1 : a.quote.id.localeCompare(b.quote.id)));
  const start = (page - 1) * pageSize;

  const authors: SearchResults["authors"]["items"] = [];
  const themes: SearchResults["themes"]["items"] = [];
  let authorTotal = 0;
  let themeTotal = 0;
  if (page === 1) {
    const rankedAuthors: Array<{ author: Author; quoteCount: number; score: number }> = [];
    for (const entry of authorTotals.values()) {
      const text = names(entry.author.name);
      let score = 0;
      for (const term of query.terms) {
        const best = found(text, term, 10, 5);
        if (best === 0) {
          score = 0;
          break;
        }
        score += best;
      }
      if (score > 0) rankedAuthors.push({ ...entry, score });
    }
    rankedAuthors.sort((a, b) => b.score - a.score || b.quoteCount - a.quoteCount || a.author.slug.localeCompare(b.author.slug));
    authorTotal = rankedAuthors.length;
    for (const { author, quoteCount } of rankedAuthors.slice(0, GROUP_LIMIT)) authors.push({ author, quoteCount });

    const rankedThemes: Array<{ theme: Theme; quoteCount: number; score: number }> = [];
    for (const theme of corpus.themes) {
      const quoteCount = themeTotals.get(theme.slug) ?? 0;
      if (quoteCount === 0) continue;
      const name = themeNames.get(theme.slug) ?? "";
      const description = names(theme.description);
      let score = 0;
      for (const term of query.terms) {
        const best = Math.max(found(name, term, 10, 5), found(description, term, 2, 1));
        if (best === 0) {
          score = 0;
          break;
        }
        score += best;
      }
      if (score > 0) rankedThemes.push({ theme, quoteCount, score });
    }
    rankedThemes.sort((a, b) => b.score - a.score || b.quoteCount - a.quoteCount || a.theme.slug.localeCompare(b.theme.slug));
    themeTotal = rankedThemes.length;
    for (const { theme, quoteCount } of rankedThemes.slice(0, GROUP_LIMIT)) themes.push({ theme, quoteCount });
  }

  return {
    quotes: { items: scored.slice(start, start + pageSize).map(({ quote }) => quote), total: scored.length, hasMore: scored.length > start + pageSize },
    authors: { items: authors, total: authorTotal },
    themes: { items: themes, total: themeTotal },
  };
}

/**
 * How long a loaded library is reused. A quote that was just published or taken down shows in search within this
 * time; the page of the quote itself is always current.
 */
export const CORPUS_TTL_MS = 30_000;

const cache = new WeakMap<QuoteRepository, { loadedAt: number; corpus: Promise<SearchCorpus> }>();

/** The library to search, kept for CORPUS_TTL_MS so a burst of searches reads the store once. */
export function loadSearchCorpus(repository: QuoteRepository = getQuoteRepository(), now: number = Date.now()): Promise<SearchCorpus> {
  const kept = cache.get(repository);
  if (kept !== undefined && now - kept.loadedAt < CORPUS_TTL_MS) return kept.corpus;
  const corpus = Promise.all([repository.publishedQuotes(), repository.registeredThemes()]).then(([quotes, themes]) => ({ quotes, themes }));
  cache.set(repository, { loadedAt: now, corpus });
  // A failed read must not be kept for half a minute.
  corpus.catch(() => {
    if (cache.get(repository)?.corpus === corpus) cache.delete(repository);
  });
  return corpus;
}
