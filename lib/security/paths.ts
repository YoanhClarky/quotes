import { isLocale } from "../i18n/config.ts";
import { isPagePath, type PagePath } from "../site.ts";

/** Files Next.js generates from `app/` (icons, sitemap, robots, share image) and the favicon browsers ask for. */
const FILES = new Set(["/robots.txt", "/sitemap.xml", "/opengraph-image", "/icon.svg", "/apple-icon", "/favicon.ico"]);

/**
 * Whether a path is one the site serves. The proxy counts requests for paths that are not
 * (`unknown_path`): a scanner looking for `/wp-login.php`, `/.env` or `/admin` asks for dozens of
 * them, a visitor who mistypes an address asks for one. Whether a path is a real page is still
 * decided by Next.js: this only feeds the abuse score.
 */
export function isKnownPath(pathname: string): boolean {
  if (pathname === "/" || FILES.has(pathname)) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname === "/api/quotes" || pathname.startsWith("/api/quotes/")) return true;
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 1) return isLocale(segments[0]);
  if (segments.length === 2) return isLocale(segments[0]) && isPagePath(`/${segments[1]}`);
  return false;
}

/** Which page of a language a path is ("/create"...), or "" for the home page and for anything else. */
export function pageOfPath(pathname: string): PagePath {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 2 && isLocale(segments[0]) && isPagePath(`/${segments[1]}`)) return `/${segments[1]}` as PagePath;
  return "";
}

/** The language named by the first segment of a path (`/fr/...`), or null. */
export function localeOfPath(pathname: string) {
  const first = pathname.split("/")[1];
  return isLocale(first) ? first : null;
}
