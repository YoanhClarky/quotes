import type { Locale } from "./i18n/config.ts";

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

/** The path of a language's home page. Every language has its own prefix, English included. */
export function localePath(locale: Locale): string {
  return `/${locale}`;
}
