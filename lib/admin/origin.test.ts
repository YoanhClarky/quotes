import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isSameOrigin } from "./origin.ts";
import { allowLoginAttempt, LOGIN_LIMIT } from "./throttle.ts";

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null };
}

describe("isSameOrigin", () => {
  it("accepts a request from the site's own pages", () => {
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com", host: "quotes.codigone.com", "sec-fetch-site": "same-origin" })), true);
  });

  it("compares hosts, not schemes: nginx hands the app plain HTTP while the browser is on HTTPS", () => {
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com", host: "quotes.codigone.com" })), true);
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com", host: "127.0.0.1:3031", "x-forwarded-host": "quotes.codigone.com" })), true);
  });

  it("uses the first host when proxies are chained, and ignores case", () => {
    assert.equal(isSameOrigin(headers({ origin: "https://Quotes.Codigone.com", host: "internal", "x-forwarded-host": "quotes.codigone.com, cdn.example" })), true);
  });

  it("refuses another site, another port, and a look-alike", () => {
    assert.equal(isSameOrigin(headers({ origin: "https://evil.example", host: "quotes.codigone.com" })), false);
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com:8443", host: "quotes.codigone.com" })), false);
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com.evil.example", host: "quotes.codigone.com" })), false);
  });

  it("refuses a request without Origin, or with an Origin that is not an address", () => {
    assert.equal(isSameOrigin(headers({ host: "quotes.codigone.com" })), false);
    assert.equal(isSameOrigin(headers({ origin: "null", host: "quotes.codigone.com" })), false);
    assert.equal(isSameOrigin(headers({ origin: "", host: "quotes.codigone.com" })), false);
  });

  it("refuses when the browser itself says the request is cross-site, even if Origin looks right", () => {
    for (const site of ["cross-site", "same-site", "none"]) {
      assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com", host: "quotes.codigone.com", "sec-fetch-site": site })), false, site);
    }
  });

  it("refuses when there is no host to compare with", () => {
    assert.equal(isSameOrigin(headers({ origin: "https://quotes.codigone.com" })), false);
  });
});

describe("allowLoginAttempt", () => {
  it("lets a visitor try a few times, then makes them wait, then forgives after the window", () => {
    const ip = "203.0.113.7";
    const start = 1_000_000;
    for (let attempt = 0; attempt < LOGIN_LIMIT.attempts; attempt++) assert.deepEqual(allowLoginAttempt(ip, start + attempt), { allowed: true });
    const refused = allowLoginAttempt(ip, start + 100);
    assert.equal(refused.allowed, false);
    assert.ok(!refused.allowed && refused.retryAfterSeconds > 800 && refused.retryAfterSeconds <= 900);
    assert.deepEqual(allowLoginAttempt(ip, start + LOGIN_LIMIT.windowMs + 1_000), { allowed: true });
  });

  it("counts each address on its own", () => {
    const start = 5_000_000;
    for (let attempt = 0; attempt < LOGIN_LIMIT.attempts; attempt++) allowLoginAttempt("198.51.100.1", start);
    assert.equal(allowLoginAttempt("198.51.100.1", start).allowed, false);
    assert.equal(allowLoginAttempt("198.51.100.2", start).allowed, true);
  });

  it("does not limit a visitor whose address is unknown, rather than lump everyone together", () => {
    for (let attempt = 0; attempt < LOGIN_LIMIT.attempts * 3; attempt++) assert.equal(allowLoginAttempt(null).allowed, true);
  });
});
