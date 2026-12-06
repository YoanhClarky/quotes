import { LOCALES } from "../i18n/config.ts";
import { AUTHOR_SLUG_PATTERN, type LocalizedText } from "../quotes/types.ts";

/**
 * Field-level checks shared by every way of writing to the catalogue: the JSON and CSV imports and
 * the admin forms. One definition, so a value that one door refuses is refused by all of them.
 * Every function throws an Error whose message names the field (`path`) and is written for a person.
 */

export const MAX_FIELD_LENGTH = 10_000;
const locales = new Set<string>(LOCALES);

export function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object.`);
  return value as Record<string, unknown>;
}

export function exactKeys(value: Record<string, unknown>, allowed: string[], path: string): void {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unexpected.length > 0) throw new Error(`${path} contains unsupported field(s): ${unexpected.join(", ")}.`);
}

const LINE_BREAKS = String.fromCharCode(10, 13);

/** A control character (C0, DEL or C1) that is not a tab or a line break: never part of what anybody writes, and PostgreSQL refuses the NUL among them. */
function isControl(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (code < 32 && code !== 9 && code !== 10 && code !== 13) || (code >= 127 && code <= 159);
}

export function hasControlCharacter(value: string): boolean {
  for (const char of value) if (isControl(char)) return true;
  return false;
}

/** The text without its control characters. With `keepLineBreaks` false a line break becomes a space (a name, a title: one line). */
export function withoutControls(value: string, keepLineBreaks = true): string {
  let out = "";
  for (const char of value) {
    if (isControl(char)) continue;
    out += !keepLineBreaks && LINE_BREAKS.includes(char) ? " " : char;
  }
  return out;
}

export type EncodingProblem = "replacement" | "question_mark";

/**
 * Text that was damaged on its way here, which is never what anybody meant. A file saved in another
 * encoding (Excel's "CSV" in French is one) and read as UTF-8 gives U+FFFD, the replacement character;
 * a tool that cannot write accents writes "?" in their place: "Gl?ck", "C?est", "n?o". The second is
 * recognised by a question mark with a letter right after it, which no sentence has. A damaged word
 * that ends in the question mark ("caf? ") cannot be told from a real question, and is not caught.
 */
const REPLACEMENT_CHARACTER = String.fromCharCode(0xfffd);

export function encodingProblem(value: string): EncodingProblem | null {
  if (value.includes(REPLACEMENT_CHARACTER)) return "replacement";
  if (/\?\p{L}/u.test(value)) return "question_mark";
  return null;
}

export function text(value: unknown, path: string, maximum = MAX_FIELD_LENGTH): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximum) {
    throw new Error(`${path} must be a non-empty string of at most ${maximum} characters.`);
  }
  if (hasControlCharacter(value)) throw new Error(`${path} contains a control character (a NUL byte, for instance), which is not text: is the file really UTF-8?`);
  if (encodingProblem(value) !== null) {
    throw new Error(`${path} looks damaged: it holds a "?" stuck to a letter or the replacement character, which is what accents become when a file is saved or read in the wrong encoding. Save it as UTF-8.`);
  }
  return value.trim();
}

export function localized(value: unknown, path: string): LocalizedText {
  const input = record(value, path);
  const output: Record<string, string> = {};
  for (const [locale, entry] of Object.entries(input)) {
    if (!locales.has(locale)) throw new Error(`${path}.${locale} is not a supported site locale.`);
    output[locale] = text(entry, `${path}.${locale}`);
  }
  if (!output.en) throw new Error(`${path}.en is required as the fallback language.`);
  return output as LocalizedText;
}

export function slug(value: unknown, path: string): string {
  const result = text(value, path, 60);
  if (!AUTHOR_SLUG_PATTERN.test(result) || result === "__proto__") {
    throw new Error(`${path} must be a lowercase slug using letters, numbers and single hyphens.`);
  }
  return result;
}

export function unique<T>(items: T[], key: (item: T) => string, path: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) throw new Error(`${path} contains duplicate entry "${value}".`);
    seen.add(value);
  }
}

/** A real calendar date written YYYY-MM-DD (no "2025-02-30"). */
export function isoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** BCP 47 language tag as the database accepts it ("en", "pt-BR", "lzh"). */
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/;
