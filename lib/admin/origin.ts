export interface RequestHeaders {
  get(name: string): string | null;
}

/**
 * Whether a request that changes something comes from this site's own pages, the check against
 * cross-site request forgery for the routes that Next.js's own Server Action check does not cover.
 *
 * The session cookie is already `SameSite=Strict`, so a browser does not send it on a cross-site
 * request; this is the second lock. A request is refused when:
 * - the browser says it is not same-origin (`Sec-Fetch-Site`), or
 * - it has no `Origin` header (every browser sends one on a POST; its absence means a script or a
 *   very old browser, neither of which this back office serves), or
 * - the `Origin` host is not the host the request was sent to. Only hosts are compared, not the
 *   scheme: behind nginx the app sees plain HTTP while the browser is on HTTPS.
 */
export function isSameOrigin(headers: RequestHeaders): boolean {
  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;

  const origin = headers.get("origin");
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  // `x-forwarded-host` may hold a list when several proxies are chained: the first is the visitor's.
  const forwarded = headers.get("x-forwarded-host")?.split(",")[0].trim();
  const host = (forwarded || headers.get("host"))?.toLowerCase();
  return host !== undefined && host !== "" && host === originHost;
}
