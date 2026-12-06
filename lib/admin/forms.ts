import { LANGUAGE_TAG, MAX_FIELD_LENGTH, isoDate, withoutControls } from "../db/fields.ts";
import { LOCALES, type Locale } from "../i18n/config.ts";
import { AUTHOR_CATEGORIES, AUTHOR_SLUG_PATTERN, THEME_CATEGORIES, type AuthorCategory, type LocalizedText, type QuoteStatus, type ThemeCategory } from "../quotes/types.ts";
import type { AuthorInput, QuoteInput, ThemeInput } from "./catalogue.ts";
import { encodingMessage, normalizeLanguage, slugify } from "./csv-import.ts";

/**
 * Turns what a form sent into a record the catalogue accepts, or says what is wrong in each field.
 * The form's own checks (required, maxlength) are comfort: everything is checked again here, because
 * a request does not have to come from the form.
 */

export interface FormReader {
  get(name: string): FormDataEntryValue | null;
}

/** Problems by field name; `form` holds a problem that belongs to no single field. */
export class FormError extends Error {
  readonly fields: Record<string, string>;
  constructor(fields: Record<string, string>) {
    super(Object.values(fields)[0] ?? "Formulaire invalide.");
    this.fields = fields;
  }
}

const STATUSES: readonly QuoteStatus[] = ["draft", "published", "archived"];
const authorCategories = new Set<string>(AUTHOR_CATEGORIES);
const themeCategories = new Set<string>(THEME_CATEGORIES);

function value(form: FormReader, name: string): string {
  const entry = form.get(name);
  return typeof entry === "string" ? withoutControls(entry).trim() : "";
}

function localizedFields(form: FormReader, prefix: string, label: string, errors: Record<string, string>, { required }: { required: boolean }): LocalizedText | null {
  const entries: Record<string, string> = {};
  for (const locale of LOCALES) {
    const text = value(form, `${prefix}_${locale}`);
    if (text === "") continue;
    if (text.length > MAX_FIELD_LENGTH) errors[`${prefix}_${locale}`] = `${label} (${locale}) : ${MAX_FIELD_LENGTH} caractères au plus.`;
    else entries[locale] = text;
  }
  if (!entries.en) {
    if (required && errors[`${prefix}_en`] === undefined) errors[`${prefix}_en`] = `${label} en anglais : obligatoire (c'est la langue de repli).`;
    return null;
  }
  return entries as LocalizedText;
}

function slugField(form: FormReader, errors: Record<string, string>, derivedFrom: string | undefined): string {
  let slug = value(form, "slug");
  if (slug === "" && derivedFrom) slug = slugify(derivedFrom);
  if (slug === "") errors.slug = "Le slug est obligatoire (il ne peut pas être déduit du nom : donnez-en un).";
  else if (!AUTHOR_SLUG_PATTERN.test(slug)) errors.slug = "Slug invalide : minuscules, chiffres et tirets seulement (60 caractères au plus).";
  return slug;
}

export function parseQuoteForm(form: FormReader): QuoteInput {
  const errors: Record<string, string> = {};

  const text = value(form, "text");
  if (text === "") errors.text = "La citation est obligatoire.";
  else if (text.length > MAX_FIELD_LENGTH) errors.text = `La citation dépasse ${MAX_FIELD_LENGTH} caractères.`;
  else if (encodingMessage(text) !== null) errors.text = `La citation ${encodingMessage(text)}`;

  const language = normalizeLanguage(value(form, "language"));
  if (!LANGUAGE_TAG.test(language)) errors.language = "Langue : un code comme en, fr, es, pt, de, it, ar, zh, la.";

  const author = value(form, "author");
  if (author === "") errors.author = "Choisissez un auteur dans la liste.";
  const theme = value(form, "theme");
  if (theme === "") errors.theme = "Choisissez un thème dans la liste.";

  const status = value(form, "status") as QuoteStatus;
  if (!STATUSES.includes(status)) errors.status = "Statut : brouillon, publiée ou archivée.";

  const addedAt = value(form, "added_at");
  if (addedAt !== "" && !isoDate(addedAt)) errors.added_at = "Date invalide (AAAA-MM-JJ).";

  const translations: Partial<Record<Locale, string>> = {};
  for (const locale of LOCALES) {
    const translation = value(form, `translation_${locale}`);
    if (translation === "") continue;
    if (translation.length > MAX_FIELD_LENGTH) errors[`translation_${locale}`] = `Traduction (${locale}) : ${MAX_FIELD_LENGTH} caractères au plus.`;
    else if (encodingMessage(translation) !== null) errors[`translation_${locale}`] = `La traduction (${locale}) ${encodingMessage(translation)}`;
    else translations[locale] = translation;
  }

  const title = localizedFields(form, "source_title", "Titre de l'œuvre", errors, { required: false });
  const reference = value(form, "source_reference");
  if (reference.length > 500) errors.source_reference = "Référence : 500 caractères au plus.";
  let source: QuoteInput["source"] = null;
  if (title) source = { title, ...(reference ? { reference } : {}) };
  else if (reference !== "" && errors.source_reference === undefined) errors.source_title_en = "Une référence demande le titre de l'œuvre (en anglais).";
  else if (LOCALES.some((locale) => value(form, `source_title_${locale}`) !== "") && errors.source_title_en === undefined) {
    errors.source_title_en = "Le titre de l'œuvre doit exister en anglais.";
  }

  if (Object.keys(errors).length > 0) throw new FormError(errors);
  return { text, language, author, theme, translations, source, addedAt: addedAt === "" ? null : addedAt, status };
}

export function parseAuthorForm(form: FormReader): AuthorInput {
  const errors: Record<string, string> = {};
  const name = localizedFields(form, "name", "Nom", errors, { required: true });
  const years = localizedFields(form, "years", "Dates", errors, { required: true });
  const description = localizedFields(form, "description", "Description", errors, { required: true });
  const slug = slugField(form, errors, name?.en);
  const category = value(form, "category");
  if (!authorCategories.has(category)) errors.category = "Choisissez une catégorie.";
  if (Object.keys(errors).length > 0 || !name || !years || !description) throw new FormError(errors);
  return { slug, name, years, description, category: category as AuthorCategory, allowHomonym: form.get("allow_homonym") !== null };
}

export function parseThemeForm(form: FormReader): ThemeInput {
  const errors: Record<string, string> = {};
  const name = localizedFields(form, "name", "Nom", errors, { required: true });
  const description = localizedFields(form, "description", "Description", errors, { required: true });
  const slug = slugField(form, errors, name?.en);
  const category = value(form, "category") || "general";
  if (!themeCategories.has(category)) errors.category = "Choisissez une catégorie.";
  if (Object.keys(errors).length > 0 || !name || !description) throw new FormError(errors);
  return { slug, name, description, category: category as ThemeCategory, allowHomonym: form.get("allow_homonym") !== null };
}
