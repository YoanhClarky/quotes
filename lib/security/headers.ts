import { CHARACTER_IMAGE_ORIGIN } from "../authors/character-origin.ts";
import { PORTRAIT_ORIGIN } from "../authors/portrait-origin.ts";

/** A fresh, unpredictable value for each request: it is what lets one inline script run under the CSP. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export interface CspOptions {
  nonce: string;
  /** Development needs `eval` (React's debugging) and inline styles (Fast Refresh). Production needs neither. */
  isDev: boolean;
  /** Only when the page is served over HTTPS: asking a plain-HTTP localhost to upgrade would break it. */
  secure: boolean;
  /** Google Analytics is on: open exactly the Google addresses it needs, and only then. */
  analytics?: boolean;
}

/** What gtag.js needs, from Google's own CSP guide for Analytics 4. */
const ANALYTICS_SCRIPT = "https://www.googletagmanager.com";
const ANALYTICS_CONNECT = [
  "https://www.google-analytics.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.googletagmanager.com",
];
const ANALYTICS_IMG = ["https://www.google-analytics.com", "https://*.google-analytics.com", "https://*.googletagmanager.com"];

/**
 * The Content Security Policy. Scripts run only if they come from this origin or carry this
 * request's nonce, so an injected script would not run. There is no `strict-dynamic`: Cloudflare
 * can add its own same-origin script at the edge, which `'self'` still allows.
 *
 * Nothing third-party is allowed, except the public folder of portraits in the project's own S3 bucket and AniList's server of
 * thumbnails for manga characters (images only, both) and Google's addresses for Analytics while it is on. The day
 * AdSense or Turnstile's widget is added, extend `script-src`, `connect-src` and `frame-src` here,
 * and only for what is used.
 */
export function buildCsp({ nonce, isDev, secure, analytics = false }: CspOptions): string {
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, ...(analytics ? [ANALYTICS_SCRIPT] : []), ...(isDev ? ["'unsafe-eval'"] : [])];
  const imgSrc = ["'self'", "data:", PORTRAIT_ORIGIN, CHARACTER_IMAGE_ORIGIN, ...(analytics ? ANALYTICS_IMG : [])];
  const connectSrc = ["'self'", ...(analytics ? ANALYTICS_CONNECT : []), ...(isDev ? ["ws:", "wss:"] : [])];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    `style-src 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    `img-src ${imgSrc.join(" ")}`,
    "font-src 'self'",
    `connect-src ${connectSrc.join(" ")}`,
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (secure) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/**
 * Headers that do not depend on the request, sent with every response (next.config.ts).
 * HSTS is ignored by browsers over plain HTTP, so it is harmless on localhost.
 */
export function staticSecurityHeaders(): Array<{ key: string; value: string }> {
  return [
    { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=()",
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  ];
}
