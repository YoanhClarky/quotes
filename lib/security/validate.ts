import { QUOTE_ID_PATTERN, QUOTE_THEMES, isQuoteTheme, type QuoteTheme } from "../quotes/types.ts";

/** Most quotes one request can return, and how deep a visitor can page. Together they cap what one query can reach. */
export const MAX_LIMIT = 10;
export const DEFAULT_LIMIT = 10;
export const MAX_PAGE = 10;

export type ValidationError = {
  ok: false;
  code: "unknown_parameter" | "duplicate_parameter" | "invalid_parameter";
  message: string;
};
export type Validated<T> = { ok: true; value: T } | ValidationError;

export interface ListQuery {
  theme?: QuoteTheme;
  limit: number;
  page: number;
}

const ALLOWED = new Set(["limit", "page", "theme"]);

function fail(code: ValidationError["code"], message: string): ValidationError {
  return { ok: false, code, message };
}

/** A strict positive integer: digits only, no sign, no zero padding, at most three digits. */
function strictInteger(text: string): number | null {
  return /^[1-9]\d{0,2}$/.test(text) ? Number(text) : null;
}

/**
 * Reads the query string of the quote list. It refuses rather than corrects: an unknown or repeated
 * parameter, a number out of range or a topic that does not exist is a 400, never silently clamped.
 * Silent clamping would let a scraper believe it is paging when it is not, and hides client bugs.
 */
export function parseListQuery(params: URLSearchParams): Validated<ListQuery> {
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (!ALLOWED.has(key)) return fail("unknown_parameter", `Unknown parameter "${key.slice(0, 32)}".`);
    if (seen.has(key)) return fail("duplicate_parameter", `Parameter "${key}" must appear once.`);
    seen.add(key);
  }

  let limit = DEFAULT_LIMIT;
  const rawLimit = params.get("limit");
  if (rawLimit !== null) {
    const parsed = strictInteger(rawLimit);
    if (parsed === null || parsed > MAX_LIMIT) return fail("invalid_parameter", `"limit" must be a whole number from 1 to ${MAX_LIMIT}.`);
    limit = parsed;
  }

  let page = 1;
  const rawPage = params.get("page");
  if (rawPage !== null) {
    const parsed = strictInteger(rawPage);
    if (parsed === null || parsed > MAX_PAGE) return fail("invalid_parameter", `"page" must be a whole number from 1 to ${MAX_PAGE}.`);
    page = parsed;
  }

  const rawTheme = params.get("theme");
  if (rawTheme !== null && !isQuoteTheme(rawTheme)) {
    return fail("invalid_parameter", `"theme" must be one of: ${QUOTE_THEMES.join(", ")}.`);
  }

  return { ok: true, value: { limit, page, ...(rawTheme !== null ? { theme: rawTheme as QuoteTheme } : {}) } };
}

/** Whether a string has the shape of a quote id. A wrong shape is refused before any lookup. */
export function isValidQuoteId(id: string): boolean {
  return QUOTE_ID_PATTERN.test(id);
}
