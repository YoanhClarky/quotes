import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CHARACTER_IMAGE_ORIGIN } from "../authors/character-origin.ts";
import { PORTRAIT_ORIGIN } from "../authors/portrait-origin.ts";
import { buildCsp, newNonce, staticSecurityHeaders } from "./headers.ts";
import { isKnownPath, localeOfPath, pageOfPath } from "./paths.ts";
import { TURNSTILE_VERIFY_URL, turnstileSecret, verifyTurnstile } from "./turnstile.ts";

const directive = (csp: string, name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `)) ?? "";

describe("Content Security Policy", () => {
  const production = buildCsp({ nonce: "abc123", isDev: false, secure: true });

  it("allows scripts only from the site or with this request's nonce, never inline or eval", () => {
    assert.equal(directive(production, "script-src"), "script-src 'self' 'nonce-abc123'");
    assert.ok(!production.includes("unsafe-eval") && !production.includes("unsafe-inline"));
  });

  it("allows styles from the site or with the nonce", () => {
    assert.equal(directive(production, "style-src"), "style-src 'self' 'nonce-abc123'");
  });

  it("allows nothing from third parties, except images from the portraits folder of the project's own bucket and AniList's thumbnails of manga characters", () => {
    assert.deepEqual(production.match(/https?:\/\/[^\s;]+/g), [PORTRAIT_ORIGIN, CHARACTER_IMAGE_ORIGIN]);
    assert.equal(directive(production, "img-src"), `img-src 'self' data: ${PORTRAIT_ORIGIN} ${CHARACTER_IMAGE_ORIGIN}`);
    assert.equal(directive(production, "default-src"), "default-src 'self'");
    assert.equal(directive(production, "connect-src"), "connect-src 'self'");
  });

  it("forbids plugins, framing, base-tag changes and foreign form targets", () => {
    for (const expected of ["object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) {
      assert.ok(production.split("; ").includes(expected), expected);
    }
  });

  it("asks for HTTPS only when the page came over HTTPS, so localhost still works", () => {
    assert.ok(production.includes("upgrade-insecure-requests"));
    assert.ok(!buildCsp({ nonce: "n", isDev: false, secure: false }).includes("upgrade-insecure-requests"));
  });

  it("loosens only what development needs", () => {
    const dev = buildCsp({ nonce: "n", isDev: true, secure: false });
    assert.ok(directive(dev, "script-src").includes("'unsafe-eval'"));
    assert.ok(directive(dev, "style-src").includes("'unsafe-inline'"));
    assert.ok(directive(dev, "connect-src").includes("ws:"));
  });

  it("uses a fresh, long, URL-safe-enough nonce for each request", () => {
    const nonces = new Set(Array.from({ length: 200 }, () => newNonce()));
    assert.equal(nonces.size, 200);
    for (const nonce of nonces) assert.match(nonce, /^[A-Za-z0-9+/]{22}==$/); // 16 random bytes
  });
});

describe("static security headers", () => {
  const headers = Object.fromEntries(staticSecurityHeaders().map(({ key, value }) => [key, value]));

  it("covers transport, sniffing, framing, referrers, features and cross-origin isolation", () => {
    assert.match(headers["Strict-Transport-Security"], /max-age=\d{8,}/);
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
    assert.equal(headers["X-Frame-Options"], "DENY");
    assert.equal(headers["Referrer-Policy"], "strict-origin-when-cross-origin");
    assert.equal(headers["Cross-Origin-Opener-Policy"], "same-origin");
    assert.equal(headers["Cross-Origin-Resource-Policy"], "same-origin");
    assert.match(headers["Permissions-Policy"], /camera=\(\).*microphone=\(\).*geolocation=\(\)/);
  });

  it("does not commit the whole domain to HSTS preload", () => {
    assert.ok(!/preload/i.test(headers["Strict-Transport-Security"]));
  });
});

describe("known paths", () => {
  it("recognises what the site serves", () => {
    for (const path of ["/", "/fr", "/en", "/zh", "/robots.txt", "/sitemap.xml", "/opengraph-image", "/icon.svg", "/favicon.ico", "/api/quotes", "/api/quotes/q_4h8w2nzk6e", "/_next/image", "/en/create", "/zh/create", "/ar/create", "/en/quotes", "/ar/quotes", "/en/topics", "/ar/topics", "/en/topics/mind", "/en/topics/stoicism", "/zh/topics/ethics", "/en/authors", "/ar/authors", "/en/authors/seneca", "/en/authors/new-author", "/zh/authors/confucius", "/en/search", "/ar/search", "/zh/search"]) {
      assert.ok(isKnownPath(path), path);
    }
  });

  it("recognises the pages of the accounts, a public creation and its image, and only exact ones", () => {
    const uuid = "0b9c2a3e-5a63-4f6e-9d4f-1a2b3c4d5e6f";
    for (const path of ["/en/login", "/fr/register", "/ar/verify", "/de/forgot-password", "/it/reset-password", "/es/account", "/pt/account/settings", "/en/account/review", "/fr/account/review", "/zh/c/abcdefghij", `/api/account/thumb/${uuid}`, "/c/abcdefghij/image", "/admin/creations", "/admin/reviews"]) {
      assert.ok(isKnownPath(path), path);
    }
    for (const path of ["/login", "/account", "/c/abcdefghij", "/c/abcdefghij/image/x", "/c/short/image", "/c/ABCDEFGHIJ/image", "/c/abcdefghij/IMAGE", "/account/review", "/en/account/review/x", "/admin/reviews/x", "/en/c/short", "/en/c/abcdefghij/image", "/en/account/other", "/api/account", "/api/account/", "/api/account/thumb/not-a-uuid", `/api/account/thumb/${uuid}/x`, `/api/account/thumb/${uuid.toUpperCase()}`, "/admin/creations/x"]) {
      assert.ok(!isKnownPath(path), path);
    }
  });

  it("recognises the back office's own addresses, and only those", () => {
    for (const path of ["/admin", "/admin/login", "/admin/import", "/admin/quotes", "/admin/quotes/new", "/admin/quotes/q_4h8w2nzk6e", "/admin/authors", "/admin/authors/new", "/admin/authors/seneca", "/admin/themes", "/admin/themes/new", "/admin/themes/stoicism", "/api/admin/import", "/api/admin/lookup", "/api/admin/example"]) {
      assert.ok(isKnownPath(path), path);
    }
    for (const path of ["/admin/", "/admin/config.php", "/admin/login/x", "/admin/quotes/new/x", "/admin/quotes/Bad%20Slug", "/admin/quotes/UPPER", "/admin/..", "/admin/quotes/..", "/api/admin/export", "/api/admin/import/x", "/administrator"]) {
      assert.ok(!isKnownPath(path), path);
    }
  });

  it("does not recognise what scanners ask for", () => {
    for (const path of ["/wp-login.php", "/.env", "/xmlrpc.php", "/fr/nope", "/api/admin", "/FR", "/..%2f", "/.git/config", "/phpmyadmin/", "/en/create/x", "/xx/create", "/en/Create", "/en/admin", "/create", "/en/create/../x", "/topics", "/en/topics/Bad%20Slug", "/en/topics/Mind", "/en/topics/mind/x", "/xx/topics", "/en/topics/..", "/en/topics/%6dind", "/authors", "/en/authors/Bad%20Slug", "/en/authors/Seneca", "/en/authors/SENECA", "/en/authors/seneca/x", "/en/authors/%73eneca", "/en/authors/..", "/xx/authors/seneca", "/search", "/xx/search", "/en/Search", "/en/search/x"]) {
      assert.ok(!isKnownPath(path), path);
    }
  });

  it("finds which page of a language a path is, and nothing for anything else", () => {
    assert.equal(pageOfPath("/fr/create"), "/create");
    assert.equal(pageOfPath("/fr/topics"), "/topics");
    assert.equal(pageOfPath("/ar/topics/ethics"), "/topics/ethics");
    assert.equal(pageOfPath("/fr/topics/stoicism"), "/topics/stoicism");
    assert.equal(pageOfPath("/fr/authors"), "/authors");
    assert.equal(pageOfPath("/fr/authors/seneca"), "/authors/seneca");
    assert.equal(pageOfPath("/fr"), "");
    assert.equal(pageOfPath("/"), "");
    for (const other of ["/create", "/xx/create", "/fr/create/x", "/fr/admin", "/fr/CREATE", "/api/quotes", "/fr/create%2f", "/topics/mind", "/fr/topics/mind/x", "/authors/seneca", "/fr/authors/seneca/x"]) {
      assert.equal(pageOfPath(other), "", other);
    }
  });

  it("finds the language of a path", () => {
    assert.equal(localeOfPath("/fr"), "fr");
    assert.equal(localeOfPath("/fr/anything"), "fr");
    assert.equal(localeOfPath("/"), null);
    assert.equal(localeOfPath("/api/quotes"), null);
    assert.equal(localeOfPath("/frx"), null);
  });
});

describe("Turnstile", () => {
  const reply = (body: unknown, ok = true): typeof fetch =>
    (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it("is off without a secret, and reads it from the environment when set", () => {
    assert.equal(turnstileSecret({}), null);
    assert.equal(turnstileSecret({ TURNSTILE_SECRET_KEY: "  " }), null);
    assert.equal(turnstileSecret({ TURNSTILE_SECRET_KEY: " s3cret " }), "s3cret");
  });

  it("refuses a missing or oversized token without calling Cloudflare", async () => {
    let calls = 0;
    const spy = (async () => {
      calls++;
      return { ok: true, json: async () => ({ success: true }) };
    }) as unknown as typeof fetch;
    for (const token of [null, undefined, "", "   "]) {
      assert.deepEqual(await verifyTurnstile({ token, secret: "s", fetchImpl: spy }), { ok: false, reason: "missing_token" });
    }
    assert.deepEqual(await verifyTurnstile({ token: "x".repeat(3000), secret: "s", fetchImpl: spy }), { ok: false, reason: "invalid_token" });
    assert.equal(calls, 0);
  });

  it("accepts a token Cloudflare approves, and sends the secret, the token and the address", async () => {
    let seen: { url: string; body: URLSearchParams; method?: string } | undefined;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, body: init.body as URLSearchParams, method: init.method };
      return { ok: true, json: async () => ({ success: true }) };
    }) as unknown as typeof fetch;
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "sec", ip: "203.0.113.9", fetchImpl }), { ok: true });
    assert.equal(seen?.url, TURNSTILE_VERIFY_URL);
    assert.equal(seen?.method, "POST");
    assert.equal(seen?.body.get("secret"), "sec");
    assert.equal(seen?.body.get("response"), "tok");
    assert.equal(seen?.body.get("remoteip"), "203.0.113.9");
  });

  it("rejects a token Cloudflare refuses", async () => {
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "s", fetchImpl: reply({ success: false }) }), { ok: false, reason: "invalid_token" });
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "s", fetchImpl: reply({}) }), { ok: false, reason: "invalid_token" });
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "s", fetchImpl: reply({ success: "true" }) }), { ok: false, reason: "invalid_token" });
  });

  it("says 'unavailable', not 'invalid', when Cloudflare cannot be reached or answers an error", async () => {
    const down = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "s", fetchImpl: down }), { ok: false, reason: "unavailable" });
    assert.deepEqual(await verifyTurnstile({ token: "tok", secret: "s", fetchImpl: reply({}, false) }), { ok: false, reason: "unavailable" });
  });
});
