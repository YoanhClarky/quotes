import type { QueryResultRow } from "pg";

import { getPool } from "./pool.ts";
import type { AuthorCatalogueEntry, CatalogueIndex, CatalogueStats, QuotePage, QuoteQuery, QuoteRepository } from "../quotes/repository.ts";
import type { Author, AuthorCategory, Quote, Theme } from "../quotes/types.ts";
import type { Locale } from "../i18n/config.ts";

interface QuoteRow extends QueryResultRow {
  id: string;
  original_text: string;
  original_language: string;
  translations: Quote["translations"];
  source: Quote["source"];
  added_at: Date | string;
  status: Quote["status"];
  is_demo: boolean;
  author_slug: string;
  author_name: Author["name"];
  author_years: Author["years"];
  author_description: Author["description"];
  author_category: Author["category"];
  theme_slug: string;
}

function mapQuote(row: QuoteRow): Quote {
  return {
    id: row.id,
    text: row.original_text,
    originalLanguage: row.original_language,
    translations: row.translations,
    source: row.source,
    addedAt: typeof row.added_at === "string" ? row.added_at.slice(0, 10) : row.added_at.toISOString().slice(0, 10),
    status: row.status,
    isDemo: row.is_demo,
    author: {
      slug: row.author_slug,
      name: row.author_name,
      years: row.author_years,
      description: row.author_description,
      category: row.author_category,
    },
    theme: row.theme_slug,
  };
}

const QUOTE_SELECT = `
  SELECT q.id, q.original_text, q.original_language, q.translations, q.source, q.added_at,
         q.status, q.is_demo, a.slug AS author_slug, a.name AS author_name,
         a.years AS author_years, a.description AS author_description, a.category AS author_category,
         q.theme_slug
  FROM quotes q
  JOIN authors a ON a.slug = q.author_slug
`;

function mapAuthor(row: { slug: string; name: Author["name"]; years: Author["years"]; description: Author["description"]; category: Author["category"] }): Author {
  return { slug: row.slug, name: row.name, years: row.years, description: row.description, category: row.category };
}

export const postgresQuoteRepository: QuoteRepository = {
  async list({ theme, author, limit, page, random }: QuoteQuery): Promise<QuotePage> {
    const offset = (page - 1) * limit;
    const orderBy = random ? "ORDER BY random()" : "ORDER BY q.added_at DESC, q.id";
    const result = await getPool().query<QuoteRow>(
      `${QUOTE_SELECT}
       WHERE q.status = 'published'
         AND ($1::text IS NULL OR q.theme_slug = $1)
         AND ($2::text IS NULL OR q.author_slug = $2)
       ${orderBy}
       LIMIT $3 OFFSET $4`,
      [theme ?? null, author ?? null, limit + 1, offset],
    );
    return { items: result.rows.slice(0, limit).map(mapQuote), hasMore: result.rows.length > limit };
  },
  async findById(id: string) {
    const result = await getPool().query<QuoteRow>(`${QUOTE_SELECT} WHERE q.status = 'published' AND q.id = $1`, [id]);
    return result.rows[0] ? mapQuote(result.rows[0]) : null;
  },
  async publishedQuotes() {
    const result = await getPool().query<QuoteRow>(`${QUOTE_SELECT} WHERE q.status = 'published' ORDER BY q.added_at DESC, q.id`);
    return result.rows.map(mapQuote);
  },
  async registeredAuthors() {
    const result = await getPool().query("SELECT slug, name, years, description, category FROM authors ORDER BY slug");
    return result.rows.map(mapAuthor);
  },
  async authorCatalogue({ category, locale, limit, page }: { category: AuthorCategory; locale: Locale; limit: number; page: number }) {
    const result = await getPool().query(
      `SELECT a.slug, a.name, a.years, a.description, a.category,
              count(q.id)::int AS quote_count
       FROM authors a
       LEFT JOIN quotes q ON q.author_slug = a.slug AND q.status = 'published'
       WHERE a.category = $1
       GROUP BY a.slug
       ORDER BY a.name->>$2, a.slug
       LIMIT $3 OFFSET $4`,
      [category, locale, limit + 1, (page - 1) * limit],
    );
    const hasMore = result.rows.length > limit;
    const items: AuthorCatalogueEntry[] = result.rows.slice(0, limit).map((row) => ({
      author: mapAuthor(row),
      quoteCount: row.quote_count,
    }));
    return { items, hasMore };
  },
  async catalogueStats(): Promise<CatalogueStats> {
    const [totals, groups] = await Promise.all([
      getPool().query(
        `SELECT (SELECT count(*)::int FROM authors) AS authors,
                (SELECT count(*)::int FROM quotes WHERE status = 'published') AS quotes,
                (SELECT count(*)::int FROM quotes WHERE status = 'published' AND is_demo = false) AS real_quotes`,
      ),
      getPool().query(
        `SELECT a.category, count(DISTINCT a.slug)::int AS authors,
                count(q.id)::int AS quotes
         FROM authors a
         LEFT JOIN quotes q ON q.author_slug = a.slug AND q.status = 'published'
         GROUP BY a.category`,
      ),
    ]);
    const categories: CatalogueStats["categories"] = {};
    for (const row of groups.rows) categories[row.category] = { authors: row.authors, quotes: row.quotes };
    return { authors: totals.rows[0].authors, quotes: totals.rows[0].quotes, realQuotes: totals.rows[0].real_quotes, categories };
  },
  async authors() {
    const result = await getPool().query(
      `SELECT DISTINCT a.slug, a.name, a.years, a.description, a.category
       FROM authors a JOIN quotes q ON q.author_slug = a.slug
       WHERE q.status = 'published' ORDER BY a.slug`,
    );
    return result.rows.map(mapAuthor);
  },
  async realAuthors() {
    const result = await getPool().query(
      `SELECT DISTINCT a.slug, a.name, a.years, a.description, a.category
       FROM authors a JOIN quotes q ON q.author_slug = a.slug
       WHERE q.status = 'published' AND q.is_demo = false ORDER BY a.slug`,
    );
    return result.rows.map(mapAuthor);
  },
  async findAuthor(slug: string) {
    const result = await getPool().query("SELECT slug, name, years, description, category FROM authors WHERE slug = $1", [slug]);
    return result.rows[0] ? mapAuthor(result.rows[0]) : null;
  },
  async registeredThemes() {
    const result = await getPool().query("SELECT slug, name, description, category FROM themes ORDER BY slug");
    return result.rows.map((row): Theme => ({ slug: row.slug, name: row.name, description: row.description, category: row.category }));
  },
  async themeCatalogue() {
    const result = await getPool().query(
      `SELECT t.slug, t.name, t.description, t.category,
              count(q.id) FILTER (WHERE q.status = 'published')::int AS quote_count,
              count(q.id) FILTER (WHERE q.status = 'published' AND q.is_demo = false)::int AS real_quote_count,
              count(q.id) FILTER (WHERE q.status = 'published' AND q.is_demo = true)::int AS demo_quote_count
       FROM themes t
       LEFT JOIN quotes q ON q.theme_slug = t.slug
       GROUP BY t.slug
       ORDER BY t.slug`,
    );
    return result.rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      description: row.description,
      category: row.category,
      quoteCount: row.quote_count,
      hasRealQuotes: row.real_quote_count > 0,
      hasDemoQuotes: row.demo_quote_count > 0,
    }));
  },
  async findTheme(slug: string) {
    const result = await getPool().query("SELECT slug, name, description, category FROM themes WHERE slug = $1", [slug]);
    return result.rows[0]
      ? { slug: result.rows[0].slug, name: result.rows[0].name, description: result.rows[0].description, category: result.rows[0].category }
      : null;
  },
  async catalogueIndex(): Promise<CatalogueIndex> {
    const pool = getPool();
    const real = "status = 'published' AND is_demo = false";
    const [quotes, authors, themes] = await Promise.all([
      pool.query(`SELECT id, to_char(added_at, 'YYYY-MM-DD') AS added_at FROM quotes WHERE ${real} ORDER BY added_at DESC, id`),
      pool.query(
        `SELECT author_slug AS slug, count(*)::int AS quote_count, to_char(max(added_at), 'YYYY-MM-DD') AS last_added
         FROM quotes WHERE ${real} GROUP BY author_slug ORDER BY author_slug`,
      ),
      pool.query(
        `SELECT theme_slug AS slug, count(*)::int AS quote_count, to_char(max(added_at), 'YYYY-MM-DD') AS last_added
         FROM quotes WHERE ${real} GROUP BY theme_slug ORDER BY theme_slug`,
      ),
    ]);
    return {
      quotes: quotes.rows.map((row) => ({ id: row.id, addedAt: row.added_at })),
      authors: authors.rows.map((row) => ({ slug: row.slug, quoteCount: row.quote_count, lastAdded: row.last_added })),
      themes: themes.rows.map((row) => ({ slug: row.slug, quoteCount: row.quote_count, lastAdded: row.last_added })),
    };
  },
};
