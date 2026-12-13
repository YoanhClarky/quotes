import type { Locale } from "./i18n/config.ts";
import { AUTHOR_SLUG_PATTERN, QUOTE_ID_PATTERN, QUOTE_THEMES, isQuoteTheme, type QuoteTheme } from "./quotes/types.ts";

/**
 * The address that serves the pages. Search engines get it as the canonical host, in every
 * `canonical`, `hreflang`, `og:url` and sitemap entry. If the server one day redirects the other
 * way, change it here and in NEXT_PUBLIC_SITE_URL in the same step.
 */
export const DEFAULT_SITE_URL = "https://quotes.codigone.com";

/** The origin for a raw `NEXT_PUBLIC_SITE_URL`: trimmed, no trailing slash, the default when unset or empty. */
export function resolveSiteUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim().replace(/\/+$/, "");
  return value === "" ? DEFAULT_SITE_URL : value;
}

export const SITE = {
  name: "Quotes",
  /** Public origin used for canonical URLs, the sitemap, hreflang and Open Graph (see DEFAULT_SITE_URL). */
  url: resolveSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  /** The family of products the site belongs to. */
  parent: { name: "Codigone", url: "https://codigone.com" },
} as const;

export function absoluteUrl(path: string): string {
  return `${SITE.url}${path === "/" ? "" : path}`;
}

/**
 * The pages a language has, as the path that follows its prefix: "" is the home page. Add a page
 * here and the abuse guard, the sitemap and the language menu all know about it. There is one page
 * per topic (`/topics/mind`), one per author (`/authors/seneca`) and one per quote
 * (`/quotes/q_4h8w2nzk6e`). Their slugs and ids are syntax-checked here and looked up against the
 * database in their route.
 */
export type PagePath =
  | ""
  | "/create"
  | "/quotes"
  | `/quotes/${string}`
  | "/topics"
  | `/topics/${string}`
  | "/authors"
  | `/authors/${string}`
  | "/search"
  | AccountPage
  | `/c/${string}`;

/**
 * The pages of the visitor accounts. They exist in every language but are private: never in the
 * sitemap, never indexed, never cached (see `isPrivatePage`).
 */
export const ACCOUNT_PAGES = ["/login", "/register", "/verify", "/forgot-password", "/reset-password", "/account", "/account/settings", "/account/review"] as const;
export type AccountPage = (typeof ACCOUNT_PAGES)[number];

/** The pages every language has, whatever the library holds. */
export const PAGE_PATHS: readonly PagePath[] = [
  "",
  "/create",
  "/quotes",
  "/topics",
  ...QUOTE_THEMES.map((theme): PagePath => `/topics/${theme}`),
  "/authors",
  "/search",
  ...ACCOUNT_PAGES,
];

const AUTHOR_PREFIX = "/authors/";
const QUOTE_PREFIX = "/quotes/";
const PUBLIC_CREATION_PREFIX = "/c/";

/** The address of a public creation ends in this: ten random lowercase letters and digits. */
export const PUBLIC_CREATION_SLUG = /^[a-z0-9]{10}$/;

export function isPagePath(value: unknown): value is PagePath {
  if (typeof value !== "string") return false;
  if ((PAGE_PATHS as readonly string[]).includes(value)) return true;
  if (value.startsWith(AUTHOR_PREFIX)) return AUTHOR_SLUG_PATTERN.test(value.slice(AUTHOR_PREFIX.length));
  if (value.startsWith(QUOTE_PREFIX)) return QUOTE_ID_PATTERN.test(value.slice(QUOTE_PREFIX.length));
  if (value.startsWith(PUBLIC_CREATION_PREFIX)) return PUBLIC_CREATION_SLUG.test(value.slice(PUBLIC_CREATION_PREFIX.length));
  const topic = value.startsWith("/topics/") ? value.slice("/topics/".length) : "";
  return isQuoteTheme(topic);
}

/** Pages that must never be indexed or cached: the account pages, and the public pages of creations (shared by link, not listed). */
export function isPrivatePage(page: PagePath): boolean {
  return (ACCOUNT_PAGES as readonly string[]).includes(page) || page.startsWith(PUBLIC_CREATION_PREFIX);
}

/** The public page of a creation. */
export function publicCreationPath(slug: string): PagePath {
  return `${PUBLIC_CREATION_PREFIX}${slug}`;
}

/** The page of one topic. */
export function topicPath(theme: QuoteTheme): PagePath {
  return `/topics/${theme}`;
}

/** The page of one author, by slug. Only an address for a known slug is ever served (see isPagePath). */
export function authorPath(slug: string): PagePath {
  return `${AUTHOR_PREFIX}${slug}`;
}

/** The page of one quote, by its opaque id (`q_` and ten letters or digits). */
export function quotePath(id: string): PagePath {
  return `${QUOTE_PREFIX}${id}`;
}

/** Request header the proxy sets so the layout knows which page it is for (the language menu stays on it). */
export const PAGE_HEADER = "x-quotes-page";

/**
 * Request header the proxy always sets, to "admin" for the back office and "site" for the rest. The
 * root layout reads it to leave the visitor-facing extras (Analytics) out of the back office.
 */
export const AREA_HEADER = "x-quotes-area";

/** The path of a page in a language. Every language has its own prefix, English included. */
export function localePath(locale: Locale, page: PagePath = ""): string {
  return `/${locale}${page}`;
}
