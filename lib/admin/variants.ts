import type { Db } from "./store.ts";

/**
 * "The same quote, written a little differently". The fingerprint that makes a quote unique in
 * the database (lib/db/import.ts) ignores case, spacing and Unicode form, and nothing else, so
 * "Hello, world." and "Hello world" are two quotes to it. This is the looser comparison the import
 * uses on top of that, to warn about, and by default skip, such near copies:
 *
 *  - the same text with different punctuation, quote marks or apostrophes (’ and ' alike);
 *  - the same text without its accents, or with Arabic vowel marks left out;
 *  - a text that is already stored as the *translation* of another quote by the same author, in
 *    that language (the catalogue keeps translations inside the original quote, never as quotes
 *    of their own, so a file listing one as a line would otherwise add it a second time).
 */

/**
 * What two texts are compared on: letters and digits only, in lower case, without accents. Spaces
 * go too, so "well-known" and "well known" meet. Letters of every script stay, so a Chinese or an
 * Arabic quote is compared as it is written.
 */
export function textKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export interface ExistingQuote {
  id: string;
  /** Language the quote was written in. */
  language: string;
  text: string;
  /** Its stored fingerprint: a match on this is an exact duplicate, which the database already handles. */
  hash: string;
  translations: Record<string, string>;
}

export type VariantMatch = { id: string; relation: "same" | "translation"; locale?: string };

/** The existing quotes of some authors, ready to be asked "is this one already here, in other words?". */
export class VariantIndex {
  private readonly originals = new Map<string, Array<{ id: string; hash: string }>>();
  private readonly translated = new Map<string, { id: string; locale: string }>();

  add(author: string, quote: ExistingQuote): void {
    const key = `${author}\u0000${quote.language}\u0000${textKey(quote.text)}`;
    const list = this.originals.get(key) ?? [];
    list.push({ id: quote.id, hash: quote.hash });
    this.originals.set(key, list);
    for (const [locale, value] of Object.entries(quote.translations)) {
      const translatedKey = `${author}\u0000${locale}\u0000${textKey(value)}`;
      if (!this.translated.has(translatedKey)) this.translated.set(translatedKey, { id: quote.id, locale });
    }
  }

  /**
   * An existing quote that says the same thing in other words, or null. A quote with the very same
   * fingerprint is not reported: that is an exact duplicate, and the database skips and counts it.
   */
  find(author: string, language: string, key: string, exactHash: string): VariantMatch | null {
    if (key === "") return null;
    const same = this.originals.get(`${author}\u0000${language}\u0000${key}`);
    if (same && !same.some((entry) => entry.hash === exactHash)) return { id: same[0].id, relation: "same" };
    const translation = this.translated.get(`${author}\u0000${language}\u0000${key}`);
    if (translation) return { id: translation.id, relation: "translation", locale: translation.locale };
    return null;
  }
}

/** Past this many existing quotes for the authors of one file, the check is not made (and the report says so). */
export const MAX_EXISTING_QUOTES = 300_000;

interface Row {
  id: string;
  author_slug: string;
  original_language: string;
  original_text: string;
  translations: Record<string, string> | null;
  content_hash: string;
}

/** Loads what the authors of a file already have. Null when that is too much to compare against. */
export async function loadVariantIndex(db: Db, authors: string[]): Promise<VariantIndex | null> {
  if (authors.length === 0) return new VariantIndex();
  const result = await db.query<Row>(
    `SELECT id, author_slug, original_language, original_text, translations, content_hash
     FROM quotes WHERE author_slug = ANY($1::text[]) LIMIT ${MAX_EXISTING_QUOTES + 1}`,
    [authors],
  );
  if (result.rows.length > MAX_EXISTING_QUOTES) return null;
  const index = new VariantIndex();
  for (const row of result.rows) {
    index.add(row.author_slug, {
      id: row.id,
      language: row.original_language,
      text: row.original_text,
      hash: row.content_hash.trim(),
      translations: row.translations ?? {},
    });
  }
  return index;
}
