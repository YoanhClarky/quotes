import { NextResponse, type NextRequest } from "next/server";

import { isGaActive } from "@/lib/analytics";
import { apiError } from "@/lib/api/response";
import { LOCALE_COOKIE, LOCALE_HEADER } from "@/lib/i18n/config";
import { entryLocale } from "@/lib/i18n/negotiate";
import { clientIp } from "@/lib/security/client-ip";
import { getGuard, bucketFor, type GuardDecision } from "@/lib/security/guard";
import { buildCsp, newNonce } from "@/lib/security/headers";
import { isKnownPath, localeOfPath, pageOfPath } from "@/lib/security/paths";
import { PAGE_HEADER } from "@/lib/site";

/**
 * Runs before every page and API request, in this order:
 *  1. the abuse guard (rate limits and short holds), which can answer 429 on its own;
 *  2. `/` sends the visitor to a language: the one they chose, else their browser's, else English;
 *  3. requests for paths the site does not have are counted (scanners try dozens), then answered
 *     with the site's own 404: JSON under /api, a localized page elsewhere;
 *  4. the language and a fresh CSP nonce are passed to the page through request headers.
 *
 * Incoming `x-nonce`, `x-quotes-locale` and CSP headers are always overwritten, never trusted.
 * All the logic is in lib/, where it is tested without Next.js.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const guard = getGuard();
  const ip = clientIp(request.headers);

  const decision = guard.check(ip, pathname);
  if (decision.action === "reject") return tooManyRequests(decision);

  const visitorLocale = entryLocale(request.cookies.get(LOCALE_COOKIE)?.value, request.headers.get("accept-language"));

  if (pathname === "/") {
    // Next.js refuses a relative Location here, so the URL is absolute. It is built on the address
    // the visitor used, which is why nginx must forward the Host header (see README).
    const target = request.nextUrl.clone();
    target.pathname = `/${visitorLocale}`;
    if (request.headers.get("x-forwarded-proto") === "https") target.protocol = "https:";
    const redirect = NextResponse.redirect(target, 307);
    // The answer depends on who asks, so no cache may hand it to somebody else.
    redirect.headers.set("Vary", "Accept-Language, Cookie");
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }

  const known = isKnownPath(pathname);
  if (!known) guard.report(ip, "unknown_path", pathname);

  if (bucketFor(pathname) === "api") {
    if (!known) return apiError(404, "not_found", "No such endpoint.");
    return NextResponse.next();
  }

  const pathLocale = localeOfPath(pathname);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(LOCALE_HEADER, pathLocale ?? visitorLocale);
  requestHeaders.set(PAGE_HEADER, pageOfPath(pathname));

  const nonce = newNonce();
  const secure = request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https";
  const csp = buildCsp({ nonce, isDev: process.env.NODE_ENV !== "production", secure, analytics: isGaActive() });
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("content-security-policy", csp);
  const init = { request: { headers: requestHeaders } };

  let response: NextResponse;
  if (!known) {
    // An address the site does not have (/about, /fr/nothing, /en/topics/nothing): render the 404
    // in the page's language, or the visitor's when the address names none. The address in the
    // browser does not change, and the status stays 404. This also covers the topic pages: their
    // route accepts any word, so the proxy is what keeps an unknown topic from reaching it.
    const target = request.nextUrl.clone();
    target.pathname = `/${pathLocale ?? visitorLocale}/not-found`;
    response = NextResponse.rewrite(target, init);
  } else {
    response = NextResponse.next(init);
  }
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

function tooManyRequests(decision: Extract<GuardDecision, { action: "reject" }>): Response {
  const headers = {
    "Retry-After": String(decision.retryAfterSeconds),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (decision.bucket === "api") {
    return new Response(
      JSON.stringify({ error: { code: decision.reason, message: "Too many requests. Slow down and retry later." } }),
      { status: 429, headers: { ...headers, "Content-Type": "application/json; charset=utf-8", "X-Robots-Tag": "noindex" } },
    );
  }
  return new Response("Too many requests. Please slow down and try again shortly.\n", {
    status: 429,
    headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
  });
}

export const config = {
  // Everything except the build's static files and image optimizer, which need neither a limit nor a CSP.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
