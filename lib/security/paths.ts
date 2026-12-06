import { isLocale } from "../i18n/config.ts";
import { isPagePath, type PagePath } from "../site.ts";

/** Files Next.js generates from `app/` (icons, sitemap, robots, share image) and the favicon browsers ask for. */
const FILES = new Set(["/robots.txt", "/sitemap.xml", "/opengraph-image", "/icon.svg", "/apple-icon", "/favicon.ico"]);

const ADMIN_PAGES = /^\/admin(?:\/(?:login|import|quotes|authors|themes|creations|reviews|activity))?$|^\/admin\/(?:quotes|authors|themes)\/(?:new|[a-z0-9_-]{1,64})$/;
const ADMIN_API = new Set(["/api/admin/import", "/api/admin/lookup", "/api/admin/example", "/api/admin/activity"]);

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** The thumbnail of one of a signed-in visitor's creations. */
const ACCOUNT_THUMBNAIL = new RegExp(`^/api/account/thumb/${UUID}$`);
/** The image of a public creation: what Facebook and other sites fetch to show a shared link. */
const PUBLIC_IMAGE = /^\/c\/[a-z0-9]{10}\/image$/;

/** The image of a public creation: a route that answers with a picture, never with a page. */
export function isPublicImagePath(pathname: string): boolean {
  return PUBLIC_IMAGE.test(pathname);
}

/**
 * The back office's own addresses, and only those: `/admin/anything-else` is still a path the site
 * does not have, so a scanner trying `/admin/config.php` is counted like any other.
 */
export function isAdminPath(pathname: string): boolean {
  return ADMIN_PAGES.test(pathname) || ADMIN_API.has(pathname);
}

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
  if (isAdminPath(pathname)) return true;
  if (ACCOUNT_THUMBNAIL.test(pathname) || PUBLIC_IMAGE.test(pathname)) return true;
  const [first, ...rest] = pathname.split("/").filter(Boolean);
  if (rest.length === 0) return isLocale(first);
  return isLocale(first) && isPagePath(`/${rest.join("/")}`);
}

/** Which page of a language a path is ("/create", "/topics/mind"...), or "" for the home page and for anything else. */
export function pageOfPath(pathname: string): PagePath {
  const [first, ...rest] = pathname.split("/").filter(Boolean);
  const page = `/${rest.join("/")}`;
  return rest.length > 0 && isLocale(first) && isPagePath(page) ? page : "";
}

/** The language named by the first segment of a path (`/fr/...`), or null. */
export function localeOfPath(pathname: string) {
  const first = pathname.split("/")[1];
  return isLocale(first) ? first : null;
}
