import type { Pool } from "pg";

import { LOCALES, type Locale } from "../i18n/config.ts";
import { encodingProblem, hasControlCharacter, isoDate, LANGUAGE_TAG, MAX_FIELD_LENGTH } from "../db/fields.ts";
import { importCatalogue, quoteHash, type CatalogueImport, type ImportResult } from "../db/import.ts";
import { AUTHOR_CATEGORIES, AUTHOR_SLUG_PATTERN, THEME_CATEGORIES, type LocalizedText } from "../quotes/types.ts";
import { CsvError, DEFAULT_CSV_LIMITS, parseCsv, type CsvLimits, type CsvRow, type CsvTable } from "./csv.ts";
import { loadVariantIndex, textKey, type VariantIndex } from "./variants.ts";

/**
 * Turns a CSV file into catalogue records and writes them, through the same transactional code as
 * the JSON import (lib/db/import.ts). A person, or Claude, writes names and labels; this resolves
 * them against what the database holds, says precisely what is wrong on which line, and only then
 * writes. Nothing is written when a line is wrong, unless asked to skip the wrong lines.
 */

export type ImportKind = "quotes" | "authors" | "themes";

export interface CsvImportOptions {
  /** "auto" reads the column names to decide. */
  kind: ImportKind | "auto";
  /** Language of the quotes whose line has no `language` column or value. */
  defaultLanguage: string;
  /** Status of the quotes whose line has no `status` value. */
  defaultStatus: "draft" | "published";
  /** Import the good lines and report the bad ones, instead of refusing the whole file. */
  skipInvalid: boolean;
  /**
   * Add quotes that repeat one already there "in other words" (other punctuation, no accents, or
   * already stored as a translation) instead of skipping them. Exact duplicates are never added.
   */
  allowVariants: boolean;
  /** Do everything and report, then roll back. */
  dryRun: boolean;
  limits?: CsvLimits;
}

export const DEFAULT_OPTIONS: CsvImportOptions = {
  kind: "auto",
  defaultLanguage: "en",
  defaultStatus: "draft",
  skipInvalid: false,
  allowVariants: false,
  dryRun: true,
};

export interface Issue {
  /** Line in the file, or 0 for the file as a whole. */
  line: number;
  column?: string;
  message: string;
}

export interface UnknownReference {
  value: string;
  rows: number;
  firstLine: number;
  suggestions: string[];
}

export interface CsvImportReport {
  kind: ImportKind;
  delimiter: string;
  dryRun: boolean;
  /** True when the records are in the database (not a dry run, and nothing blocked it). */
  written: boolean;
  /** Data lines read (blank lines excluded). */
  rows: number;
  valid: number;
  invalid: number;
  duplicatesInFile: number;
  /** Lines that repeat an earlier line of the file in other words, and were skipped. */
  variantsInFile: number;
  /** Lines that repeat a quote already in the database in other words (or as a translation), and were skipped. */
  variantsInDatabase: number;
  /** The first of those, with the quote each one repeats, so they can be looked at. */
  variants: Array<{ line: number; existingId: string; relation: "same" | "translation"; locale?: string }>;
  /** What the database did (or would do) with the valid lines; null when nothing was sent to it. */
  result: ImportResult | null;
  errors: Issue[];
  warnings: Issue[];
  /** Errors beyond the first ones listed (the lists are capped so a bad file does not make a huge answer). */
  errorsOmitted: number;
  unknownAuthors: UnknownReference[];
  unknownThemes: UnknownReference[];
  ignoredColumns: string[];
  sample: Array<{ line: number; text: string; author: string; theme: string; language: string; status: string }>;
  milliseconds: number;
}

/** A problem with the file as a whole: the answer to the person is a sentence, not a report. */
export class CsvImportError extends Error {}

const MAX_LISTED = 100;
const STATUS_WORDS: Record<string, "draft" | "published"> = {
  draft: "draft",
  brouillon: "draft",
  published: "published",
  publie: "published",
  publiee: "published",
  public: "published",
};
const LANGUAGE_WORDS: Record<string, string> = {
  english: "en", anglais: "en", francais: "fr", french: "fr", espanol: "es", espagnol: "es", spanish: "es",
  portugues: "pt", portugais: "pt", portuguese: "pt", deutsch: "de", allemand: "de", german: "de",
  italiano: "it", italien: "it", italian: "it", arabe: "ar", arabic: "ar", chinois: "zh", chinese: "zh",
  latin: "la", japonais: "ja", japanese: "ja", russe: "ru", russian: "ru",
};

const locales = new Set<string>(LOCALES);
const authorCategories = new Set<string>(AUTHOR_CATEGORIES);
const themeCategories = new Set<string>(THEME_CATEGORIES);

// ---------------------------------------------------------------------------------------------
// Names

/** Lowercase, no accents, letters and digits separated by single spaces: how names are compared. */
export function nameKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** A readable slug from a name ("Léo Tolstoï" gives "leo-tolstoi"), or "" when it has no Latin letters or digits. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= 60) return slug;
  return slug.slice(0, 60).replace(/-[^-]*$/, "").replace(/-+$/, "") || slug.slice(0, 60).replace(/-+$/, "");
}

const HEADER_ALIASES: Record<string, string> = {
  text: "text", texte: "text", citation: "text", quote: "text",
  author: "author", auteur: "author", author_slug: "author", auteur_slug: "author",
  theme: "theme", topic: "theme", sujet: "theme", theme_slug: "theme",
  language: "language", langue: "language", lang: "language",
  status: "status", statut: "status",
  added_at: "added_at", date: "added_at", date_ajout: "added_at",
  source: "source_title_en", source_title: "source_title_en", titre_source: "source_title_en", oeuvre: "source_title_en", ouvrage: "source_title_en",
  reference: "source_reference", source_reference: "source_reference", ref: "source_reference", reference_source: "source_reference",
  slug: "slug",
  name: "name_en", nom: "name_en",
  years: "years_en", annees: "years_en", dates: "years_en", vie: "years_en",
  description: "description_en", desc: "description_en",
  category: "category", categorie: "category",
};

const LOCALIZED_PREFIXES: Record<string, string> = {
  translation: "translation", traduction: "translation", text: "translation", texte: "translation",
  source_title: "source_title", source: "source_title", titre_source: "source_title", oeuvre: "source_title",
  name: "name", nom: "name",
  years: "years", annees: "years", dates: "years",
  description: "description", desc: "description",
};

export function normalizeHeader(header: string): string {
  return header
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** The name a column goes by inside this module (`translation_fr`, `name_en`...), or null when it is not one this import knows. */
export function canonicalColumn(header: string): string | null {
  const key = normalizeHeader(header);
  const exact = HEADER_ALIASES[key];
  if (exact !== undefined) return exact;
  const split = /^(.+)_([a-z]{2})$/.exec(key);
  if (split && locales.has(split[2]) && LOCALIZED_PREFIXES[split[1]] !== undefined) return `${LOCALIZED_PREFIXES[split[1]]}_${split[2]}`;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Resolving authors and themes by name

export interface Reference {
  slug: string;
  /** Every name it goes by: its slug and its name in each language. */
  names: string[];
  /** The name suggested to the person when a typo is close. */
  label: string;
}

export interface ReferenceIndex {
  slugs: Set<string>;
  byName: Map<string, Set<string>>;
  labels: Map<string, string>;
  /** Normalised English names and slugs, the candidates for "did you mean". */
  candidates: Array<{ key: string; slug: string }>;
}

export function buildReferenceIndex(references: Reference[]): ReferenceIndex {
  const slugs = new Set<string>();
  const byName = new Map<string, Set<string>>();
  const labels = new Map<string, string>();
  const candidates: Array<{ key: string; slug: string }> = [];
  for (const reference of references) {
    slugs.add(reference.slug);
    labels.set(reference.slug, reference.label);
    for (const name of [reference.slug, ...reference.names]) {
      const key = nameKey(name);
      if (key === "") continue;
      const owners = byName.get(key) ?? new Set<string>();
      owners.add(reference.slug);
      byName.set(key, owners);
    }
    const english = nameKey(reference.label);
    if (english !== "") candidates.push({ key: english, slug: reference.slug });
    candidates.push({ key: nameKey(reference.slug), slug: reference.slug });
  }
  return { slugs, byName, labels, candidates };
}

export type Resolution =
  | { ok: true; slug: string; /** Other records that go by the same name, when the choice was made between several. */ alsoNamed?: string[] }
  | { ok: false; reason: "unknown" }
  | { ok: false; reason: "ambiguous"; slugs: string[] };

/**
 * A value is taken as a slug first, then as a name in any language, ignoring accents and case.
 *
 * When several records share a name, the one whose slug is exactly that name's slug is taken
 * ("Voltaire" is `voltaire`, not `aurelio-voltaire`): the slug is the canonical address, and the
 * catalogue has real such pairs. The others are named in `alsoNamed` so the person is told. With no
 * such record the name is ambiguous and the person must give the slug.
 */
export function resolveReference(value: string, index: ReferenceIndex): Resolution {
  if (index.slugs.has(value)) return { ok: true, slug: value };
  const owners = index.byName.get(nameKey(value));
  if (owners === undefined) return { ok: false, reason: "unknown" };
  if (owners.size === 1) return { ok: true, slug: [...owners][0] };
  const canonical = slugify(value);
  if (canonical !== "" && owners.has(canonical)) {
    return { ok: true, slug: canonical, alsoNamed: [...owners].filter((slug) => slug !== canonical).sort() };
  }
  return { ok: false, reason: "ambiguous", slugs: [...owners].sort() };
}

/** Edit distance, giving up as soon as it is certain to exceed `limit` (returns limit + 1). */
export function editDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let row = 1; row <= a.length; row++) {
    const current = [row];
    let smallest = row;
    for (let column = 1; column <= b.length; column++) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1;
      const value = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + cost);
      current.push(value);
      if (value < smallest) smallest = value;
    }
    if (smallest > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length];
}

/** Up to three registered names close to a value nobody recognised: a typo, a missing accent, a swapped word. */
export function suggest(value: string, index: ReferenceIndex): string[] {
  const key = nameKey(value);
  if (key.length < 3) return [];
  const limit = Math.max(2, Math.floor(key.length * 0.25));
  const scored = new Map<string, number>();
  for (const candidate of index.candidates) {
    let score = editDistance(key, candidate.key, limit);
    if (score > limit && key.length >= 5 && (candidate.key.includes(key) || key.includes(candidate.key))) score = limit;
    if (score <= limit && score < (scored.get(candidate.slug) ?? Infinity)) scored.set(candidate.slug, score);
  }
  return [...scored.entries()]
    .sort((x, y) => x[1] - y[1] || x[0].localeCompare(y[0]))
    .slice(0, 3)
    .map(([slug]) => `${index.labels.get(slug) ?? slug} (${slug})`);
}

// ---------------------------------------------------------------------------------------------
// Reading lines

class Collector {
  readonly errors: Issue[] = [];
  readonly warnings: Issue[] = [];
  errorCount = 0;
  badLines = new Set<number>();

  error(line: number, message: string, column?: string): void {
    this.errorCount++;
    this.badLines.add(line);
    if (this.errors.length < MAX_LISTED) this.errors.push({ line, message, ...(column ? { column } : {}) });
  }

  warn(line: number, message: string, column?: string): void {
    if (this.warnings.length < MAX_LISTED) this.warnings.push({ line, message, ...(column ? { column } : {}) });
  }
}

type Cells = Record<string, string>;

function toCells(row: CsvRow, columns: Array<string | null>, headerCount: number, issues: Collector): Cells | null {
  const extras = row.cells.slice(headerCount);
  if (extras.some((cell) => cell.trim() !== "")) {
    issues.error(row.line, `La ligne a ${row.cells.length} colonnes au lieu de ${headerCount} : un champ qui contient une virgule doit être entre guillemets.`);
    return null;
  }
  if (row.cells.some(hasControlCharacter)) {
    issues.error(
      row.line,
      "La ligne contient un caractère de contrôle (un octet nul, par exemple) : ce n'est pas du texte UTF-8. C'est le signe d'un CSV « Unicode » ou UTF-16 d'Excel : enregistrez-le en « CSV UTF-8 ».",
    );
    return null;
  }
  const cells: Cells = {};
  columns.forEach((column, position) => {
    if (column !== null) cells[column] = (row.cells[position] ?? "").trim();
  });
  return Object.values(cells).every((value) => value === "") ? null : cells;
}

function localizedFrom(cells: Cells, prefix: string): LocalizedText | null {
  const entries: Record<string, string> = {};
  for (const locale of LOCALES) {
    const value = cells[`${prefix}_${locale}`];
    if (value) entries[locale] = value;
  }
  return entries.en ? (entries as LocalizedText) : null;
}

export function normalizeLanguage(value: string): string {
  const word = LANGUAGE_WORDS[nameKey(value)];
  if (word !== undefined) return word;
  const [primary, ...rest] = value.trim().split("-");
  return [primary.toLowerCase(), ...rest].join("-");
}

function parseDate(value: string): string | null {
  if (isoDate(value)) return value;
  const french = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!french) return null;
  const iso = `${french[3]}-${french[2].padStart(2, "0")}-${french[1].padStart(2, "0")}`;
  return isoDate(iso) ? iso : null;
}

function tooLong(value: string): boolean {
  return value.length > MAX_FIELD_LENGTH;
}

/** What to tell about a text whose accents were lost, or null when it is fine. */
export function encodingMessage(value: string): string | null {
  switch (encodingProblem(value)) {
    case "replacement":
      return "contient le caractère de remplacement (un losange noir avec un point d'interrogation) : le fichier n'est pas enregistré en UTF-8 (dans Excel : « CSV UTF-8 »).";
    case "question_mark":
      return "contient un « ? » collé à une lettre (« Gl?ck », « C?est ») : les accents ont été perdus avant l'import. Enregistrez le fichier en UTF-8 et corrigez le texte.";
    default:
      return null;
  }
}

interface QuoteItem {
  text: string;
  language: string;
  author: string;
  theme: string;
  translations: Partial<Record<Locale, string>>;
  source: { title: LocalizedText; reference?: string } | null;
  addedAt?: string;
  status: "draft" | "published";
}

const QUOTE_REQUIRED = ["text", "author", "theme"];
const AUTHOR_REQUIRED = ["name_en", "years_en", "description_en", "category"];
const THEME_REQUIRED = ["name_en", "description_en"];

const COLUMN_LABEL: Record<string, string> = {
  text: "text (ou texte, citation)",
  author: "author (ou auteur)",
  theme: "theme (ou sujet)",
  name_en: "name_en (ou name, nom)",
  years_en: "years_en (ou years, annees)",
  description_en: "description_en (ou description)",
  category: "category (ou categorie)",
};

export function detectKind(columns: Set<string>): ImportKind | null {
  if (columns.has("text")) return "quotes";
  // Authors are the only records with dates of life; a file with names and descriptions but none is a list of themes.
  if (columns.has("name_en") && columns.has("years_en")) return "authors";
  if (columns.has("name_en") && columns.has("description_en")) return "themes";
  return null;
}

// ---------------------------------------------------------------------------------------------
// The import

interface DbAuthor { slug: string; name: LocalizedText }
interface DbTheme { slug: string; name: LocalizedText }

function reference(item: DbAuthor | DbTheme): Reference {
  return { slug: item.slug, label: item.name.en, names: Object.values(item.name) };
}

function unknownList(values: Map<string, { rows: number; firstLine: number }>, index: ReferenceIndex): UnknownReference[] {
  return [...values.entries()]
    .sort((x, y) => y[1].rows - x[1].rows || x[1].firstLine - y[1].firstLine)
    .slice(0, MAX_LISTED)
    .map(([value, info]) => ({ value, rows: info.rows, firstLine: info.firstLine, suggestions: suggest(value, index) }));
}

export async function importCsv(
  pool: Pool,
  source: string | AsyncIterable<Uint8Array | string>,
  partial: Partial<CsvImportOptions> = {},
): Promise<CsvImportReport> {
  const started = performance.now();
  const options: CsvImportOptions = { ...DEFAULT_OPTIONS, ...partial };
  const defaultLanguage = normalizeLanguage(options.defaultLanguage);
  if (!LANGUAGE_TAG.test(defaultLanguage)) throw new CsvImportError(`La langue par défaut « ${options.defaultLanguage} » n'est pas un code de langue (en, fr, es...).`);

  let table: CsvTable;
  try {
    table = await parseCsv(source, options.limits ?? DEFAULT_CSV_LIMITS);
  } catch (error) {
    if (error instanceof CsvError) throw new CsvImportError(error.line > 0 ? `Ligne ${error.line} : ${error.message}` : error.message);
    throw error;
  }

  // Which column is which.
  const columns = table.headers.map((header) => canonicalColumn(header));
  const seen = new Map<string, string>();
  columns.forEach((column, position) => {
    if (column === null) return;
    const earlier = seen.get(column);
    if (earlier !== undefined) {
      throw new CsvImportError(`Les colonnes « ${earlier} » et « ${table.headers[position]} » désignent la même chose (${column}). Gardez-en une seule.`);
    }
    seen.set(column, table.headers[position]);
  });
  const present = new Set(seen.keys());
  const kind = options.kind === "auto" ? detectKind(present) : options.kind;
  if (kind === null) {
    throw new CsvImportError(
      "Impossible de reconnaître le contenu du fichier. Citations : colonnes text, author, theme. Auteurs : name_en, years_en, description_en, category. Thèmes : name_en, description_en.",
    );
  }
  const required = kind === "quotes" ? QUOTE_REQUIRED : kind === "authors" ? AUTHOR_REQUIRED : THEME_REQUIRED;
  const missing = required.filter((column) => !present.has(column));
  if (missing.length > 0) {
    throw new CsvImportError(
      `Colonne(s) obligatoire(s) absente(s) pour des ${kind === "quotes" ? "citations" : kind === "authors" ? "auteurs" : "thèmes"} : ${missing.map((column) => COLUMN_LABEL[column]).join(", ")}. Colonnes trouvées : ${table.headers.join(", ")}.`,
    );
  }
  const ignoredColumns = table.headers.filter((_, position) => columns[position] === null);

  const issues = new Collector();
  const document: CatalogueImport = { version: 1, themes: [], authors: [], quotes: [] };
  const sample: CsvImportReport["sample"] = [];
  let valid = 0;
  let duplicatesInFile = 0;
  let variantsInFile = 0;
  let variantsInDatabase = 0;
  const variants: CsvImportReport["variants"] = [];
  let rows = 0;
  const unknownAuthors = new Map<string, { rows: number; firstLine: number }>();
  const unknownThemes = new Map<string, { rows: number; firstLine: number }>();
  let authorIndex: ReferenceIndex | null = null;
  let themeIndex: ReferenceIndex | null = null;

  if (kind === "quotes") {
    const [authors, themes] = await Promise.all([
      pool.query<DbAuthor>("SELECT slug, name FROM authors"),
      pool.query<DbTheme>("SELECT slug, name FROM themes"),
    ]);
    authorIndex = buildReferenceIndex(authors.rows.map(reference));
    themeIndex = buildReferenceIndex(themes.rows.map(reference));
    const hashes = new Set<string>();
    // Lines that are valid on their own, kept in order until the second pass has looked for repeats.
    const staged: Array<{ line: number; quote: CatalogueImport["quotes"][number] }> = [];
    // One note per distinct name that was settled between several records, not one per line.
    const warnedNames = new Set<string>();
    const noteSharedName = (value: string, found: Extract<Resolution, { ok: true }>, line: number, column: string, what: string) => {
      if (!found.alsoNamed || found.alsoNamed.length === 0 || warnedNames.has(`${column}:${value}`)) return;
      warnedNames.add(`${column}:${value}`);
      issues.warn(line, `« ${value} » est lu comme ${what} « ${found.slug} » (son slug est ce nom). D'autres portent le même nom : ${found.alsoNamed.join(", ")}. Écrivez leur slug pour les choisir.`, column);
    };

    for (const row of table.rows) {
      const cells = toCells(row, columns, table.headers.length, issues);
      if (cells === null) {
        if (row.cells.some((cell) => cell.trim() !== "")) rows++;
        continue;
      }
      rows++;
      const before = issues.errorCount;

      const text = cells.text;
      if (text === "") issues.error(row.line, "La citation est vide.", "text");
      else if (tooLong(text)) issues.error(row.line, `La citation dépasse ${MAX_FIELD_LENGTH} caractères.`, "text");
      else if (encodingMessage(text) !== null) issues.error(row.line, `La citation ${encodingMessage(text)}`, "text");

      let author: string | null = null;
      if (cells.author === "") issues.error(row.line, "L'auteur est vide.", "author");
      else {
        const found = resolveReference(cells.author, authorIndex);
        if (found.ok) {
          author = found.slug;
          noteSharedName(cells.author, found, row.line, "author", "l'auteur");
        }
        else if (found.reason === "ambiguous") issues.error(row.line, `Plusieurs auteurs s'appellent « ${cells.author} » (${found.slugs.join(", ")}) : indiquez le slug.`, "author");
        else {
          const known = unknownAuthors.get(cells.author);
          unknownAuthors.set(cells.author, { rows: (known?.rows ?? 0) + 1, firstLine: known?.firstLine ?? row.line });
          issues.error(row.line, `Auteur inconnu : « ${cells.author} ».`, "author");
        }
      }

      let theme: string | null = null;
      if (cells.theme === "") issues.error(row.line, "Le thème est vide.", "theme");
      else {
        const found = resolveReference(cells.theme, themeIndex);
        if (found.ok) {
          theme = found.slug;
          noteSharedName(cells.theme, found, row.line, "theme", "le thème");
        }
        else if (found.reason === "ambiguous") issues.error(row.line, `Plusieurs thèmes s'appellent « ${cells.theme} » (${found.slugs.join(", ")}) : indiquez le slug.`, "theme");
        else {
          const known = unknownThemes.get(cells.theme);
          unknownThemes.set(cells.theme, { rows: (known?.rows ?? 0) + 1, firstLine: known?.firstLine ?? row.line });
          issues.error(row.line, `Thème inconnu : « ${cells.theme} ».`, "theme");
        }
      }

      const language = cells.language ? normalizeLanguage(cells.language) : defaultLanguage;
      if (!LANGUAGE_TAG.test(language)) issues.error(row.line, `Langue invalide : « ${cells.language} » (attendu : en, fr, es, pt, de, it, ar, zh, la...).`, "language");

      let status = options.defaultStatus;
      if (cells.status) {
        const word = STATUS_WORDS[nameKey(cells.status)];
        if (word === undefined) issues.error(row.line, `Statut invalide : « ${cells.status} » (attendu : draft ou published ; brouillon ou publié).`, "status");
        else status = word;
      }

      let addedAt: string | undefined;
      if (cells.added_at) {
        addedAt = parseDate(cells.added_at) ?? undefined;
        if (addedAt === undefined) issues.error(row.line, `Date invalide : « ${cells.added_at} » (attendu : AAAA-MM-JJ ou JJ/MM/AAAA).`, "added_at");
      }

      const translations: Partial<Record<Locale, string>> = {};
      for (const locale of LOCALES) {
        const value = cells[`translation_${locale}`];
        if (!value) continue;
        if (tooLong(value)) issues.error(row.line, `La traduction (${locale}) dépasse ${MAX_FIELD_LENGTH} caractères.`, `translation_${locale}`);
        else if (encodingMessage(value) !== null) issues.error(row.line, `La traduction (${locale}) ${encodingMessage(value)}`, `translation_${locale}`);
        else translations[locale] = value;
      }

      let sourceItem: QuoteItem["source"] = null;
      const sourceTitle = localizedFrom(cells, "source_title");
      if (sourceTitle || cells.source_reference) {
        if (sourceTitle === null) issues.error(row.line, "Une référence est donnée sans titre d'œuvre (colonne source ou source_title_en).", "source_reference");
        else sourceItem = { title: sourceTitle, ...(cells.source_reference ? { reference: cells.source_reference.slice(0, 500) } : {}) };
      } else if (Object.keys(cells).some((key) => key.startsWith("source_title_") && cells[key])) {
        issues.error(row.line, "Un titre d'œuvre traduit est donné sans titre en anglais (source_title_en ou source).", "source_title_en");
      }

      if (issues.errorCount > before || author === null || theme === null) continue;
      staged.push({ line: row.line, quote: { text, language, author, theme, translations, source: sourceItem, ...(addedAt ? { addedAt } : {}), status } });
    }

    // Second pass: what is left is valid on its own. Now drop what repeats, in the file or in the
    // database, exactly or "in other words" (see variants.ts), and keep a few lines to show.
    const keysInFile = new Set<string>();
    let variantIndex: VariantIndex | null = null;
    if (!options.allowVariants && staged.length > 0) {
      variantIndex = await loadVariantIndex(pool, [...new Set(staged.map((entry) => entry.quote.author))]);
      if (variantIndex === null) {
        issues.warn(0, "Les auteurs de ce fichier ont trop de citations en base pour chercher les variantes : seuls les doublons exacts sont écartés.");
      }
    }
    for (const { line, quote } of staged) {
      const { text, language, author, theme, status } = quote;
      const hash = quoteHash({ author, language, text });
      if (hashes.has(hash)) {
        duplicatesInFile++;
        issues.warn(line, "Doublon d'une ligne précédente du fichier : ignoré.");
        continue;
      }
      if (!options.allowVariants) {
        const key = textKey(text);
        const fileKey = `${author}\u0000${language}\u0000${key}`;
        if (key !== "" && keysInFile.has(fileKey)) {
          variantsInFile++;
          issues.warn(line, "Même citation qu'une ligne précédente du fichier, à la ponctuation près : ignorée.");
          continue;
        }
        const found = variantIndex?.find(author, language, key, hash) ?? null;
        if (found !== null) {
          variantsInDatabase++;
          if (variants.length < MAX_LISTED) variants.push({ line, existingId: found.id, relation: found.relation, ...(found.locale ? { locale: found.locale } : {}) });
          issues.warn(
            line,
            found.relation === "same"
              ? `Même citation que ${found.id} à la ponctuation près : ignorée.`
              : `Déjà présente comme traduction (${found.locale}) de la citation ${found.id} : ignorée.`,
          );
          continue;
        }
        keysInFile.add(fileKey);
      }
      hashes.add(hash);
      valid++;
      document.quotes.push(quote);
      if (sample.length < 5) {
        sample.push({
          line,
          text: text.length > 140 ? `${text.slice(0, 137)}...` : text,
          author: authorIndex.labels.get(author) ?? author,
          theme: themeIndex.labels.get(theme) ?? theme,
          language,
          status: status ?? options.defaultStatus,
        });
      }
    }
  } else {
    const registry = await pool.query<DbAuthor>(kind === "authors" ? "SELECT slug, name FROM authors" : "SELECT slug, name FROM themes");
    const bySlug = new Map(registry.rows.map((item) => [item.slug, item]));
    const byName = new Map<string, string>();
    for (const item of registry.rows) byName.set(nameKey(item.name.en), item.slug);
    const slugs = new Set<string>();

    for (const row of table.rows) {
      const cells = toCells(row, columns, table.headers.length, issues);
      if (cells === null) {
        if (row.cells.some((cell) => cell.trim() !== "")) rows++;
        continue;
      }
      rows++;
      const before = issues.errorCount;

      const name = localizedFrom(cells, "name");
      if (name === null) issues.error(row.line, "Le nom anglais est vide (name_en).", "name_en");
      const description = localizedFrom(cells, "description");
      if (description === null) issues.error(row.line, "La description anglaise est vide (description_en).", "description_en");
      const years = kind === "authors" ? localizedFrom(cells, "years") : null;
      if (kind === "authors" && years === null) issues.error(row.line, "Les dates anglaises sont vides (years_en).", "years_en");

      let slug = cells.slug ?? "";
      if (slug === "" && name !== null) {
        slug = slugify(name.en);
        if (slug === "") issues.error(row.line, "Aucun slug ne peut être déduit de ce nom : donnez-en un (colonne slug).", "slug");
      }
      if (slug !== "" && !AUTHOR_SLUG_PATTERN.test(slug)) issues.error(row.line, `Slug invalide : « ${slug} » (minuscules, chiffres et tirets seulement, 60 caractères au plus).`, "slug");

      let category = "general";
      if (kind === "authors") {
        category = cells.category;
        if (!authorCategories.has(category)) issues.error(row.line, `Catégorie d'auteur invalide : « ${category} » (attendu : ${AUTHOR_CATEGORIES.join(", ")}).`, "category");
      } else if (cells.category) {
        category = cells.category;
        if (!themeCategories.has(category)) issues.error(row.line, `Catégorie de thème invalide : « ${category} » (attendu : ${THEME_CATEGORIES.join(", ")}).`, "category");
      }

      if (name !== null && slug !== "" && issues.errorCount === before) {
        const existing = bySlug.get(slug);
        const sameNameElsewhere = byName.get(nameKey(name.en));
        if (existing && nameKey(existing.name.en) !== nameKey(name.en)) {
          issues.error(row.line, `Le slug « ${slug} » est déjà pris par « ${existing.name.en} » : donnez un autre slug.`, "slug");
        } else if (!existing && sameNameElsewhere !== undefined) {
          issues.error(row.line, `« ${name.en} » existe déjà (slug : ${sameNameElsewhere}) : utilisez ce slug plutôt que d'en créer un second.`, "name_en");
        }
      }

      if (issues.errorCount > before || name === null || description === null) continue;

      if (slugs.has(slug)) {
        duplicatesInFile++;
        issues.warn(row.line, `Le slug « ${slug} » est déjà dans une ligne précédente du fichier : ignoré.`);
        continue;
      }
      slugs.add(slug);
      valid++;
      if (kind === "authors") {
        document.authors.push({ slug, name, years: years as LocalizedText, description, category: category as (typeof AUTHOR_CATEGORIES)[number] });
      } else {
        document.themes.push({ slug, name, description, category: category as (typeof THEME_CATEGORIES)[number] });
      }
      if (sample.length < 5) sample.push({ line: row.line, text: description.en.slice(0, 140), author: kind === "authors" ? name.en : "", theme: kind === "themes" ? name.en : "", language: "", status: "" });
    }
  }

  const invalid = issues.badLines.size;
  const blocked = invalid > 0 && !options.skipInvalid;
  let result: ImportResult | null = null;
  if (!blocked && valid > 0) {
    try {
      result = await importCatalogue(pool, document, { dryRun: options.dryRun });
    } catch (error) {
      throw new CsvImportError(error instanceof Error ? `L'import a été refusé par la base, rien n'a été écrit : ${error.message}` : "L'import a été refusé par la base, rien n'a été écrit.");
    }
  }

  return {
    kind,
    delimiter: table.delimiter,
    dryRun: options.dryRun,
    written: result !== null && !options.dryRun,
    rows,
    valid,
    invalid,
    duplicatesInFile,
    variantsInFile,
    variantsInDatabase,
    variants,
    result,
    errors: issues.errors,
    warnings: issues.warnings,
    errorsOmitted: Math.max(0, issues.errorCount - issues.errors.length),
    unknownAuthors: authorIndex ? unknownList(unknownAuthors, authorIndex) : [],
    unknownThemes: themeIndex ? unknownList(unknownThemes, themeIndex) : [],
    ignoredColumns,
    sample,
    milliseconds: Math.round(performance.now() - started),
  };
}
