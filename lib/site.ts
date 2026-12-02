import type { Locale } from "./i18n/config.ts";
import { QUOTE_THEMES, type QuoteTheme } from "./quotes/types.ts";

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
 * per topic (`/topics/mind`), so adding a topic to QUOTE_THEMES adds its page.
 */
export type PagePath = "" | "/create" | "/topics" | `/topics/${QuoteTheme}`;

export const PAGE_PATHS: readonly PagePath[] = [
  "",
  "/create",
  "/topics",
  ...QUOTE_THEMES.map((theme): PagePath => `/topics/${theme}`),
];

export function isPagePath(value: unknown): value is PagePath {
  return typeof value === "string" && (PAGE_PATHS as readonly string[]).includes(value);
}

/** The page of one topic. */
export function topicPath(theme: QuoteTheme): PagePath {
  return `/topics/${theme}`;
}

/** Request header the proxy sets so the layout knows which page it is for (the language menu stays on it). */
export const PAGE_HEADER = "x-quotes-page";

/** The path of a page in a language. Every language has its own prefix, English included. */
export function localePath(locale: Locale, page: PagePath = ""): string {
  return `/${locale}${page}`;
}
