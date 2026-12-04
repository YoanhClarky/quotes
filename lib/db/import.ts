import { createHash, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";

import { LOCALES, type Locale } from "../i18n/config.ts";
import {
  AUTHOR_CATEGORIES,
  AUTHOR_SLUG_PATTERN,
  isQuoteTheme,
  THEME_CATEGORIES,
  type AuthorCategory,
  type LocalizedText,
  type ThemeCategory,
} from "../quotes/types.ts";

const MAX_RECORDS_PER_KIND = 100_000;
const MAX_FIELD_LENGTH = 10_000;
const locales = new Set<string>(LOCALES);
const categories = new Set<string>(AUTHOR_CATEGORIES);
const themeCategories = new Set<string>(THEME_CATEGORIES);
const quoteIdAlphabet = "abcdefghijklmnopqrstuvwxyz0123456789";

export interface CatalogueImport {
  version: 1;
  themes: Array<{ slug: string; name: LocalizedText; description: LocalizedText; category: ThemeCategory }>;
  authors: Array<{ slug: string; name: LocalizedText; years: LocalizedText; description: LocalizedText; category: AuthorCategory }>;
  quotes: Array<{
    text: string;
    language: string;
    author: string;
    theme: string;
    translations: Partial<Record<Locale, string>>;
    source: { title: LocalizedText; reference?: string } | null;
    addedAt?: string;
    status?: "draft" | "published";
  }>;
}

export interface ImportResult {
  themes: { inserted: number; skipped: number };
  authors: { inserted: number; skipped: number };
  quotes: { inserted: number; skipped: number };
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object.`);
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: string[], path: string): void {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unexpected.length > 0) throw new Error(`${path} contains unsupported field(s): ${unexpected.join(", ")}.`);
}

function text(value: unknown, path: string, maximum = MAX_FIELD_LENGTH): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximum) {
    throw new Error(`${path} must be a non-empty string of at most ${maximum} characters.`);
  }
  return value.trim();
}

function localized(value: unknown, path: string): LocalizedText {
  const input = record(value, path);
  const output: Record<string, string> = {};
  for (const [locale, entry] of Object.entries(input)) {
    if (!locales.has(locale)) throw new Error(`${path}.${locale} is not a supported site locale.`);
    output[locale] = text(entry, `${path}.${locale}`);
  }
  if (!output.en) throw new Error(`${path}.en is required as the fallback language.`);
  return output as LocalizedText;
}

function slug(value: unknown, path: string): string {
  const result = text(value, path, 60);
  if (!AUTHOR_SLUG_PATTERN.test(result) || result === "__proto__") {
    throw new Error(`${path} must be a lowercase slug using letters, numbers and single hyphens.`);
  }
  return result;
}

function unique<T>(items: T[], key: (item: T) => string, path: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) throw new Error(`${path} contains duplicate entry "${value}".`);
    seen.add(value);
  }
}

export function parseCatalogueImport(value: unknown): CatalogueImport {
  const input = record(value, "document");
  exactKeys(input, ["version", "themes", "authors", "quotes"], "document");
  if (input.version !== 1) throw new Error("document.version must be 1.");
  for (const key of ["themes", "authors", "quotes"] as const) {
    if (!Array.isArray(input[key]) || input[key].length > MAX_RECORDS_PER_KIND) {
      throw new Error(`document.${key} must be an array with at most ${MAX_RECORDS_PER_KIND} entries.`);
    }
  }

  const themes = (input.themes as unknown[]).map((entry, index) => {
    const path = `themes[${index}]`;
    const item = record(entry, path);
    exactKeys(item, ["slug", "name", "description", "category"], path);
    const category = item.category === undefined ? "general" : text(item.category, `${path}.category`, 60);
    if (!themeCategories.has(category)) throw new Error(`${path}.category must be one of: ${THEME_CATEGORIES.join(", ")}.`);
    return {
      slug: slug(item.slug, `${path}.slug`),
      name: localized(item.name, `${path}.name`),
      description: localized(item.description, `${path}.description`),
      category: category as ThemeCategory,
    };
  });
  const authors = (input.authors as unknown[]).map((entry, index) => {
    const path = `authors[${index}]`;
    const item = record(entry, path);
    exactKeys(item, ["slug", "name", "years", "description", "category"], path);
    const category = slug(item.category, `${path}.category`);
    if (!categories.has(category)) throw new Error(`${path}.category must be one of: ${AUTHOR_CATEGORIES.join(", ")}.`);
    return {
      slug: slug(item.slug, `${path}.slug`),
      name: localized(item.name, `${path}.name`),
      years: localized(item.years, `${path}.years`),
      description: localized(item.description, `${path}.description`),
      category: category as AuthorCategory,
    };
  });
  const quotes = (input.quotes as unknown[]).map((entry, index) => {
    const path = `quotes[${index}]`;
    const item = record(entry, path);
    exactKeys(item, ["text", "language", "author", "theme", "translations", "source", "addedAt", "status"], path);
    const language = text(item.language, `${path}.language`, 35);
    if (!/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(language)) throw new Error(`${path}.language must be a BCP 47 language tag.`);
    const translationInput = item.translations === undefined ? {} : record(item.translations, `${path}.translations`);
    const translations: Partial<Record<Locale, string>> = {};
    for (const [locale, translation] of Object.entries(translationInput)) {
      if (!locales.has(locale)) throw new Error(`${path}.translations.${locale} is not a supported site locale.`);
      translations[locale as Locale] = text(translation, `${path}.translations.${locale}`);
    }
    let source: CatalogueImport["quotes"][number]["source"] = null;
    if (item.source !== undefined && item.source !== null) {
      const sourceInput = record(item.source, `${path}.source`);
      exactKeys(sourceInput, ["title", "reference"], `${path}.source`);
      source = {
        title: localized(sourceInput.title, `${path}.source.title`),
        ...(sourceInput.reference === undefined ? {} : { reference: text(sourceInput.reference, `${path}.source.reference`, 500) }),
      };
    }
    let addedAt: string | undefined;
    if (item.addedAt !== undefined) {
      addedAt = text(item.addedAt, `${path}.addedAt`, 10);
      const date = new Date(`${addedAt}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(addedAt) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== addedAt) {
        throw new Error(`${path}.addedAt must be a real YYYY-MM-DD date.`);
      }
    }
    const rawStatus = item.status === undefined ? "draft" : item.status;
    if (rawStatus !== "draft" && rawStatus !== "published") throw new Error(`${path}.status must be draft or published.`);
    const status: "draft" | "published" = rawStatus;
    return {
      text: text(item.text, `${path}.text`),
      language,
      author: slug(item.author, `${path}.author`),
      theme: isQuoteTheme(item.theme) ? item.theme : (() => { throw new Error(`${path}.theme must be a valid theme slug.`); })(),
      translations,
      source,
      ...(addedAt === undefined ? {} : { addedAt }),
      status,
    };
  });

  unique(themes, (item) => item.slug, "themes");
  unique(authors, (item) => item.slug, "authors");
  unique(quotes, (item) => `${item.author}\u0000${item.language}\u0000${item.text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()}`, "quotes");
  return { version: 1, themes, authors, quotes };
}

function quoteHash(quote: CatalogueImport["quotes"][number]): string {
  const identity = [quote.author, quote.language, quote.text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()].join("\u0000");
  return createHash("sha256").update(identity).digest("hex");
}

function newQuoteId(): string {
  let suffix = "";
  while (suffix.length < 10) {
    for (const byte of randomBytes(16)) {
      if (byte < 252) suffix += quoteIdAlphabet[byte % quoteIdAlphabet.length];
      if (suffix.length === 10) break;
    }
  }
  return `q_${suffix}`;
}

async function insertBatches(
  client: PoolClient,
  table: string,
  columns: string[],
  expressions: string[],
  rows: unknown[][],
): Promise<number> {
  if (rows.length === 0) return 0;
  const batchSize = 500;
  let inserted = 0;
  for (let start = 0; start < rows.length; start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    const values = batch.flat();
    const placeholders = batch.map((_, rowIndex) => {
      const base = rowIndex * columns.length;
      return `(${expressions.map((expression, columnIndex) => expression.replaceAll("?", `$${base + columnIndex + 1}`)).join(", ")})`;
    });
    const result = await client.query(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES ${placeholders.join(", ")} ON CONFLICT DO NOTHING RETURNING 1`,
      values,
    );
    inserted += result.rowCount ?? 0;
  }
  return inserted;
}

export async function importCatalogue(pool: Pool, input: unknown): Promise<ImportResult> {
  const document = parseCatalogueImport(input);
  const result: ImportResult = {
    themes: { inserted: 0, skipped: 0 },
    authors: { inserted: 0, skipped: 0 },
    quotes: { inserted: 0, skipped: 0 },
  };
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const themeRows = document.themes.map((theme) => [
      theme.slug,
      JSON.stringify(theme.name),
      JSON.stringify(theme.description),
      theme.category,
    ]);
    result.themes.inserted = await insertBatches(
      client,
      "themes",
      ["slug", "name", "description", "category"],
      ["?", "?::jsonb", "?::jsonb", "?"],
      themeRows,
    );
    result.themes.skipped = document.themes.length - result.themes.inserted;

    const authorRows = document.authors.map((author) => [
      author.slug,
      JSON.stringify(author.name),
      JSON.stringify(author.years),
      JSON.stringify(author.description),
      author.category,
    ]);
    result.authors.inserted = await insertBatches(
      client,
      "authors",
      ["slug", "name", "years", "description", "category"],
      ["?", "?::jsonb", "?::jsonb", "?::jsonb", "?"],
      authorRows,
    );
    result.authors.skipped = document.authors.length - result.authors.inserted;

    const authorSlugs = [...new Set(document.quotes.map((quote) => quote.author))];
    const themeSlugs = [...new Set(document.quotes.map((quote) => quote.theme))];
    const existingAuthors = await client.query<{ slug: string }>("SELECT slug FROM authors WHERE slug = ANY($1::text[])", [authorSlugs]);
    const existingThemes = await client.query<{ slug: string }>("SELECT slug FROM themes WHERE slug = ANY($1::text[])", [themeSlugs]);
    const authorsFound = new Set(existingAuthors.rows.map((row) => row.slug));
    const themesFound = new Set(existingThemes.rows.map((row) => row.slug));
    for (const [index, quote] of document.quotes.entries()) {
      if (!authorsFound.has(quote.author)) throw new Error(`quotes[${index}] references unknown author "${quote.author}". Include it in this import or import it first.`);
      if (!themesFound.has(quote.theme)) throw new Error(`quotes[${index}] references unknown theme "${quote.theme}". Include it in this import or import it first.`);
    }

    const quoteRows = document.quotes.map((quote) => [
      newQuoteId(),
      quote.text,
      quote.language,
      quote.author,
      quote.theme,
      JSON.stringify(quote.translations),
      quote.source === null ? null : JSON.stringify(quote.source),
      quote.addedAt ?? null,
      quote.status,
      quoteHash(quote),
    ]);
    result.quotes.inserted = await insertBatches(
      client,
      "quotes",
      ["id", "original_text", "original_language", "author_slug", "theme_slug", "translations", "source", "added_at", "status", "content_hash"],
      ["?", "?", "?", "?", "?", "?::jsonb", "?::jsonb", "COALESCE(?::date, CURRENT_DATE)", "?", "?"],
      quoteRows,
    );
    result.quotes.skipped = document.quotes.length - result.quotes.inserted;
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
