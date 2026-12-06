import type { Locale } from "../i18n/config.ts";
import { withoutControls } from "../db/fields.ts";
import { newQuoteId, quoteHash } from "../db/import.ts";
import type { AuthorCategory, LocalizedText, QuoteStatus, ThemeCategory } from "../quotes/types.ts";
import type { Db } from "./store.ts";

/**
 * What the back office reads and writes in the catalogue. Plain functions over a database handle,
 * so each is tested against a throw-away schema. Nothing here checks who is asking: that is the
 * caller's job (`adminOrThrow` in lib/admin/auth.ts), done before any of these is reached.
 */

/** A rule of the catalogue that the change would break. The message is for the administrator. */
export class CatalogueError extends Error {}

// ---------------------------------------------------------------------------------------------
// Quotes

export interface QuoteInput {
  text: string;
  language: string;
  author: string;
  theme: string;
  translations: Partial<Record<Locale, string>>;
  source: { title: LocalizedText; reference?: string } | null;
  /** YYYY-MM-DD; null keeps today's date for a new quote and the current date for an existing one. */
  addedAt: string | null;
  status: QuoteStatus;
}

export interface QuoteFilters {
  q?: string;
  status?: QuoteStatus;
  theme?: string;
  author?: string;
  page: number;
  pageSize: number;
}

export interface QuoteListItem {
  id: string;
  text: string;
  language: string;
  authorSlug: string;
  authorName: string;
  themeSlug: string;
  themeName: string;
  status: QuoteStatus;
  addedAt: string;
  isDemo: boolean;
}

export interface QuoteRecord extends QuoteListItem {
  translations: Partial<Record<Locale, string>>;
  source: { title: LocalizedText; reference?: string } | null;
}

/** A user's search text with the characters that mean something to LIKE made literal. */
export function likePattern(value: string): string {
  return `%${withoutControls(value).replace(/[\\%_]/g, "\\$&")}%`;
}

interface QuoteRow {
  id: string;
  original_text: string;
  original_language: string;
  author_slug: string;
  author_name: LocalizedText;
  theme_slug: string;
  theme_name: LocalizedText;
  status: QuoteStatus;
  added_at: string;
  is_demo: boolean;
  translations: Partial<Record<Locale, string>>;
  source: QuoteRecord["source"];
}

const QUOTE_COLUMNS = `q.id, q.original_text, q.original_language, q.author_slug, a.name AS author_name,
  q.theme_slug, t.name AS theme_name, q.status, q.added_at, q.is_demo, q.translations, q.source`;
const QUOTE_JOINS = "FROM quotes q JOIN authors a ON a.slug = q.author_slug JOIN themes t ON t.slug = q.theme_slug";

function mapQuote(row: QuoteRow): QuoteRecord {
  return {
    id: row.id,
    text: row.original_text,
    language: row.original_language,
    authorSlug: row.author_slug,
    authorName: row.author_name.en,
    themeSlug: row.theme_slug,
    themeName: row.theme_name.en,
    status: row.status,
    addedAt: row.added_at,
    isDemo: row.is_demo,
    translations: row.translations,
    source: row.source,
  };
}

export async function listQuotes(db: Db, filters: QuoteFilters): Promise<{ items: QuoteListItem[]; total: number }> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const add = (sql: (n: number) => string, value: unknown) => {
    params.push(value);
    clauses.push(sql(params.length));
  };
  if (filters.status) add((n) => `q.status = $${n}`, withoutControls(filters.status));
  if (filters.theme) add((n) => `q.theme_slug = $${n}`, withoutControls(filters.theme));
  if (filters.author) add((n) => `q.author_slug = $${n}`, withoutControls(filters.author));
  if (filters.q) add((n) => `(q.original_text ILIKE $${n} OR q.translations::text ILIKE $${n})`, likePattern(filters.q));
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

  const [rows, count] = await Promise.all([
    db.query<QuoteRow>(
      `SELECT ${QUOTE_COLUMNS} ${QUOTE_JOINS} ${where}
       ORDER BY q.created_at DESC, q.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
    ),
    db.query<{ total: string }>(`SELECT count(*) AS total FROM quotes q ${where}`, params),
  ]);
  return { items: rows.rows.map(mapQuote), total: Number(count.rows[0].total) };
}

export async function getQuote(db: Db, id: string): Promise<QuoteRecord | null> {
  const result = await db.query<QuoteRow>(`SELECT ${QUOTE_COLUMNS} ${QUOTE_JOINS} WHERE q.id = $1`, [id]);
  return result.rows[0] ? mapQuote(result.rows[0]) : null;
}

function constraintOf(error: unknown): { code?: string; constraint?: string } {
  return typeof error === "object" && error !== null ? (error as { code?: string; constraint?: string }) : {};
}

/**
 * A delete refused because quotes still point at the row. The foreign keys are ON DELETE RESTRICT,
 * which PostgreSQL reports as 23001 (restrict_violation), not 23503 (foreign_key_violation), so both count.
 */
function isStillReferenced(error: unknown): boolean {
  const { code } = constraintOf(error);
  return code === "23001" || code === "23503";
}

function quoteFailure(error: unknown): never {
  const { code, constraint } = constraintOf(error);
  if (code === "23505" && constraint === "quotes_content_hash_key") {
    throw new CatalogueError("Cette citation existe déjà pour cet auteur et cette langue.");
  }
  if (code === "23503" && constraint?.includes("author")) throw new CatalogueError("Cet auteur n'existe pas : choisissez-en un dans la liste.");
  if (code === "23503" && constraint?.includes("theme")) throw new CatalogueError("Ce thème n'existe pas : choisissez-en un dans la liste.");
  throw error;
}

export async function createQuote(db: Db, input: QuoteInput): Promise<string> {
  const hash = quoteHash({ author: input.author, language: input.language, text: input.text });
  // A random 10-character id collides about once in 3.6 quadrillion tries: three attempts are plenty.
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newQuoteId();
    try {
      await db.query(
        `INSERT INTO quotes (id, original_text, original_language, author_slug, theme_slug, translations, source, added_at, status, content_hash)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, COALESCE($8::date, CURRENT_DATE), $9, $10)`,
        [id, input.text, input.language, input.author, input.theme, JSON.stringify(input.translations), input.source ? JSON.stringify(input.source) : null, input.addedAt, input.status, hash],
      );
      return id;
    } catch (error) {
      if (constraintOf(error).constraint === "quotes_pkey") continue;
      quoteFailure(error);
    }
  }
  throw new Error("Could not find a free quote id.");
}

export async function updateQuote(db: Db, id: string, input: QuoteInput): Promise<void> {
  const hash = quoteHash({ author: input.author, language: input.language, text: input.text });
  try {
    const result = await db.query(
      `UPDATE quotes SET original_text = $2, original_language = $3, author_slug = $4, theme_slug = $5,
         translations = $6::jsonb, source = $7::jsonb, added_at = COALESCE($8::date, added_at), status = $9, content_hash = $10
       WHERE id = $1`,
      [id, input.text, input.language, input.author, input.theme, JSON.stringify(input.translations), input.source ? JSON.stringify(input.source) : null, input.addedAt, input.status, hash],
    );
    if (result.rowCount === 0) throw new CatalogueError("Cette citation n'existe plus.");
  } catch (error) {
    if (error instanceof CatalogueError) throw error;
    quoteFailure(error);
  }
}

export async function setQuoteStatus(db: Db, ids: string[], status: QuoteStatus): Promise<number> {
  if (ids.length === 0) return 0;
  const result = await db.query("UPDATE quotes SET status = $2 WHERE id = ANY($1::text[]) AND status <> $2", [ids, status]);
  return result.rowCount ?? 0;
}

export async function deleteQuotes(db: Db, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const result = await db.query("DELETE FROM quotes WHERE id = ANY($1::text[])", [ids]);
  return result.rowCount ?? 0;
}

// ---------------------------------------------------------------------------------------------
// Authors

export interface AuthorInput {
  slug: string;
  name: LocalizedText;
  years: LocalizedText;
  description: LocalizedText;
  category: AuthorCategory;
  /** Create even though another author already has this English name. */
  allowHomonym?: boolean;
}

export interface AuthorRecord {
  slug: string;
  name: LocalizedText;
  years: LocalizedText;
  description: LocalizedText;
  category: AuthorCategory;
  quoteCount: number;
}

export interface AuthorFilters {
  q?: string;
  category?: string;
  page: number;
  pageSize: number;
}

interface AuthorRow {
  slug: string;
  name: LocalizedText;
  years: LocalizedText;
  description: LocalizedText;
  category: AuthorCategory;
  quote_count: string;
}

const mapAuthor = (row: AuthorRow): AuthorRecord => ({
  slug: row.slug,
  name: row.name,
  years: row.years,
  description: row.description,
  category: row.category,
  quoteCount: Number(row.quote_count),
});

const AUTHOR_SELECT = `SELECT a.slug, a.name, a.years, a.description, a.category,
  (SELECT count(*) FROM quotes q WHERE q.author_slug = a.slug) AS quote_count FROM authors a`;

export async function listAuthors(db: Db, filters: AuthorFilters): Promise<{ items: AuthorRecord[]; total: number }> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.category) {
    params.push(withoutControls(filters.category));
    clauses.push(`a.category = $${params.length}`);
  }
  if (filters.q) {
    params.push(likePattern(filters.q));
    clauses.push(`(a.slug ILIKE $${params.length} OR a.name::text ILIKE $${params.length})`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const [rows, count] = await Promise.all([
    db.query<AuthorRow>(`${AUTHOR_SELECT} ${where} ORDER BY a.name->>'en', a.slug LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [
      ...params,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ]),
    db.query<{ total: string }>(`SELECT count(*) AS total FROM authors a ${where}`, params),
  ]);
  return { items: rows.rows.map(mapAuthor), total: Number(count.rows[0].total) };
}

export async function getAuthor(db: Db, slug: string): Promise<AuthorRecord | null> {
  const result = await db.query<AuthorRow>(`${AUTHOR_SELECT} WHERE a.slug = $1`, [slug]);
  return result.rows[0] ? mapAuthor(result.rows[0]) : null;
}

async function homonym(db: Db, table: "authors" | "themes", englishName: string, exceptSlug: string): Promise<string | null> {
  // The table name goes into the SQL text (a name cannot be a parameter): only these two are ever allowed.
  if (table !== "authors" && table !== "themes") throw new Error("homonym: unknown table");
  const result = await db.query<{ slug: string }>(`SELECT slug FROM ${table} WHERE lower(name->>'en') = lower($1) AND slug <> $2 LIMIT 1`, [englishName, exceptSlug]);
  return result.rows[0]?.slug ?? null;
}

export async function createAuthor(db: Db, input: AuthorInput): Promise<void> {
  if (!input.allowHomonym) {
    const other = await homonym(db, "authors", input.name.en, input.slug);
    if (other) throw new CatalogueError(`« ${input.name.en} » existe déjà (slug : ${other}). Cochez « autre personne du même nom » si c'est bien quelqu'un d'autre.`);
  }
  try {
    await db.query("INSERT INTO authors (slug, name, years, description, category) VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, $5)", [
      input.slug,
      JSON.stringify(input.name),
      JSON.stringify(input.years),
      JSON.stringify(input.description),
      input.category,
    ]);
  } catch (error) {
    if (constraintOf(error).code === "23505") throw new CatalogueError(`Le slug « ${input.slug} » est déjà pris : choisissez-en un autre.`);
    throw error;
  }
}

/** The slug is the address of the author's page, so it never changes: only the rest does. */
export async function updateAuthor(db: Db, input: AuthorInput): Promise<void> {
  if (!input.allowHomonym) {
    const other = await homonym(db, "authors", input.name.en, input.slug);
    if (other) throw new CatalogueError(`« ${input.name.en} » est déjà le nom de l'auteur ${other}. Cochez « autre personne du même nom » si ce sont deux personnes.`);
  }
  const result = await db.query("UPDATE authors SET name = $2::jsonb, years = $3::jsonb, description = $4::jsonb, category = $5 WHERE slug = $1", [
    input.slug,
    JSON.stringify(input.name),
    JSON.stringify(input.years),
    JSON.stringify(input.description),
    input.category,
  ]);
  if (result.rowCount === 0) throw new CatalogueError("Cet auteur n'existe plus.");
}

export async function deleteAuthor(db: Db, slug: string): Promise<void> {
  try {
    const result = await db.query("DELETE FROM authors WHERE slug = $1", [slug]);
    if (result.rowCount === 0) throw new CatalogueError("Cet auteur n'existe plus.");
  } catch (error) {
    if (isStillReferenced(error)) {
      throw new CatalogueError("Cet auteur a des citations : déplacez-les ou supprimez-les d'abord.");
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// Themes

export interface ThemeInput {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  category: ThemeCategory;
  allowHomonym?: boolean;
}

export interface ThemeRecord {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  category: ThemeCategory;
  quoteCount: number;
}

export interface ThemeFilters {
  q?: string;
  category?: string;
  page: number;
  pageSize: number;
}

interface ThemeRow {
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  category: ThemeCategory;
  quote_count: string;
}

const mapTheme = (row: ThemeRow): ThemeRecord => ({
  slug: row.slug,
  name: row.name,
  description: row.description,
  category: row.category,
  quoteCount: Number(row.quote_count),
});

const THEME_SELECT = `SELECT t.slug, t.name, t.description, t.category,
  (SELECT count(*) FROM quotes q WHERE q.theme_slug = t.slug) AS quote_count FROM themes t`;

export async function listThemes(db: Db, filters: ThemeFilters): Promise<{ items: ThemeRecord[]; total: number }> {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.category) {
    params.push(withoutControls(filters.category));
    clauses.push(`t.category = $${params.length}`);
  }
  if (filters.q) {
    params.push(likePattern(filters.q));
    clauses.push(`(t.slug ILIKE $${params.length} OR t.name::text ILIKE $${params.length})`);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const [rows, count] = await Promise.all([
    db.query<ThemeRow>(`${THEME_SELECT} ${where} ORDER BY t.name->>'en', t.slug LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [
      ...params,
      filters.pageSize,
      (filters.page - 1) * filters.pageSize,
    ]),
    db.query<{ total: string }>(`SELECT count(*) AS total FROM themes t ${where}`, params),
  ]);
  return { items: rows.rows.map(mapTheme), total: Number(count.rows[0].total) };
}

export async function getTheme(db: Db, slug: string): Promise<ThemeRecord | null> {
  const result = await db.query<ThemeRow>(`${THEME_SELECT} WHERE t.slug = $1`, [slug]);
  return result.rows[0] ? mapTheme(result.rows[0]) : null;
}

export async function createTheme(db: Db, input: ThemeInput): Promise<void> {
  if (!input.allowHomonym) {
    const other = await homonym(db, "themes", input.name.en, input.slug);
    if (other) throw new CatalogueError(`« ${input.name.en} » existe déjà (slug : ${other}). Cochez « autre thème du même nom » si c'est voulu.`);
  }
  try {
    await db.query("INSERT INTO themes (slug, name, description, category) VALUES ($1, $2::jsonb, $3::jsonb, $4)", [
      input.slug,
      JSON.stringify(input.name),
      JSON.stringify(input.description),
      input.category,
    ]);
  } catch (error) {
    if (constraintOf(error).code === "23505") throw new CatalogueError(`Le slug « ${input.slug} » est déjà pris : choisissez-en un autre.`);
    throw error;
  }
}

export async function updateTheme(db: Db, input: ThemeInput): Promise<void> {
  if (!input.allowHomonym) {
    const other = await homonym(db, "themes", input.name.en, input.slug);
    if (other) throw new CatalogueError(`« ${input.name.en} » est déjà le nom du thème ${other}. Cochez « autre thème du même nom » si c'est voulu.`);
  }
  const result = await db.query("UPDATE themes SET name = $2::jsonb, description = $3::jsonb, category = $4 WHERE slug = $1", [
    input.slug,
    JSON.stringify(input.name),
    JSON.stringify(input.description),
    input.category,
  ]);
  if (result.rowCount === 0) throw new CatalogueError("Ce thème n'existe plus.");
}

export async function deleteTheme(db: Db, slug: string): Promise<void> {
  try {
    const result = await db.query("DELETE FROM themes WHERE slug = $1", [slug]);
    if (result.rowCount === 0) throw new CatalogueError("Ce thème n'existe plus.");
  } catch (error) {
    if (isStillReferenced(error)) {
      throw new CatalogueError("Ce thème a des citations : déplacez-les ou supprimez-les d'abord.");
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// Pickers and the dashboard

export interface LookupItem {
  slug: string;
  label: string;
  hint: string;
}

/** Up to `limit` authors or themes whose slug or any-language name contains the text, those starting with it first. */
export async function lookup(db: Db, kind: "authors" | "themes", text: string, limit = 15): Promise<LookupItem[]> {
  // The table name goes into the SQL text (a name cannot be a parameter): only these two are ever allowed, whatever the caller says.
  if (kind !== "authors" && kind !== "themes") throw new Error("lookup: unknown kind");
  const query = withoutControls(text).trim();
  if (query.length < 1) return [];
  const result = await db.query<{ slug: string; label: string; hint: string | null }>(
    `SELECT slug, name->>'en' AS label, ${kind === "authors" ? "years->>'en'" : "category"} AS hint
     FROM ${kind === "authors" ? "authors" : "themes"}
     WHERE slug ILIKE $1 OR name::text ILIKE $1
     ORDER BY (lower(name->>'en') LIKE lower($2)) DESC, (slug LIKE $3) DESC, name->>'en'
     LIMIT $4`,
    [likePattern(query), `${query.replace(/[\\%_]/g, "\\$&")}%`, `${query.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`, limit],
  );
  return result.rows.map((row) => ({ slug: row.slug, label: row.label, hint: row.hint ?? "" }));
}

export interface DashboardStats {
  quotes: Record<QuoteStatus, number>;
  authors: number;
  themes: number;
  recent: Array<{ at: Date; adminEmail: string | null; action: string; target: string | null }>;
}

export async function dashboardStats(db: Db): Promise<DashboardStats> {
  const [byStatus, totals, recent] = await Promise.all([
    db.query<{ status: QuoteStatus; total: string }>("SELECT status, count(*) AS total FROM quotes GROUP BY status"),
    db.query<{ authors: string; themes: string }>("SELECT (SELECT count(*) FROM authors) AS authors, (SELECT count(*) FROM themes) AS themes"),
    db.query<{ at: Date; admin_email: string | null; action: string; target: string | null }>(
      "SELECT at, admin_email, action, target FROM admin_audit_log ORDER BY id DESC LIMIT 10",
    ),
  ]);
  const quotes: Record<QuoteStatus, number> = { draft: 0, published: 0, archived: 0 };
  for (const row of byStatus.rows) quotes[row.status] = Number(row.total);
  return {
    quotes,
    authors: Number(totals.rows[0].authors),
    themes: Number(totals.rows[0].themes),
    recent: recent.rows.map((row) => ({ at: row.at, adminEmail: row.admin_email, action: row.action, target: row.target })),
  };
}
