import type { Locale } from "../i18n/config.ts";

/**
 * Where to send a person after signing in: the page they asked for, if it is a page of this site in
 * the same language. Anything else (another site, a different scheme, a protocol-relative address,
 * a backslash trick, a path from another language) is ignored: otherwise the sign-in form would be a
 * way to send people anywhere ("open redirect").
 */
export function safeNext(value: unknown, locale: Locale): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 300) return null;
  if (value !== `/${locale}` && !value.startsWith(`/${locale}/`)) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(value) || value.startsWith("//") || value.includes("://") || value.includes("%2f%2f") || value.includes("%5c")) return null;
  try {
    const url = new URL(value, "http://localhost");
    if (url.origin !== "http://localhost") return null;
    // Dot segments are resolved by now ("/en/../x" is "/x"): the result must still be in the language.
    return url.pathname === `/${locale}` || url.pathname.startsWith(`/${locale}/`) ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}
