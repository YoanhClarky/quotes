import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { gaConfig, gaInitScript, gaScriptSrc, isGaActive, resolveGaConfig } from "./analytics.ts";
import { buildCsp } from "./security/headers.ts";

describe("resolveGaConfig", () => {
  it("is on by default but has no id, so nothing loads and nothing is invented", () => {
    assert.deepEqual(resolveGaConfig(undefined, undefined), { enabled: true, measurementId: "" });
    assert.equal(isGaActive(resolveGaConfig(undefined, undefined)), false);
  });

  it("accepts a GA4 measurement id and trims it", () => {
    assert.deepEqual(resolveGaConfig(undefined, "  G-ABC123XYZ9 "), { enabled: true, measurementId: "G-ABC123XYZ9" });
    assert.equal(isGaActive(resolveGaConfig(undefined, "G-ABC123XYZ9")), true);
  });

  it("refuses anything that is not a measurement id, because the id is written into a script", () => {
    for (const bad of ["UA-12345-1", "g-abc123", "G-", "G-AB", "G-ABC 123", "G-ABC'123", 'G-ABC"123', "G-ABC</script>", "G-ABC123;alert(1)", "G-" + "A".repeat(40), "https://x.test"]) {
      assert.equal(resolveGaConfig(undefined, bad).measurementId, "", bad);
    }
  });

  it("is switched off by NEXT_PUBLIC_GA_ENABLED=false, whatever the case, even with an id", () => {
    for (const off of ["false", "FALSE", " False "]) {
      assert.equal(isGaActive(resolveGaConfig(off, "G-ABC123XYZ9")), false, off);
    }
    for (const on of ["true", "1", "", undefined]) assert.equal(isGaActive(resolveGaConfig(on, "G-ABC123XYZ9")), true, String(on));
  });

  it("reads the real environment: with none set in a test run, Analytics is off", () => {
    if (!process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()) assert.equal(isGaActive(gaConfig), false);
  });
});

describe("Analytics scripts", () => {
  it("points the loader at Google Tag Manager with the id escaped", () => {
    assert.equal(gaScriptSrc("G-ABC123XYZ9"), "https://www.googletagmanager.com/gtag/js?id=G-ABC123XYZ9");
    assert.ok(!gaScriptSrc("G-A&B=1").includes("&B"));
  });

  it("writes the id as a JSON string in the init snippet", () => {
    const script = gaInitScript("G-ABC123XYZ9");
    assert.ok(script.includes(`gtag('config',"G-ABC123XYZ9")`));
    assert.ok(script.includes("window.dataLayer=window.dataLayer||[]"));
  });
});

describe("Content Security Policy and Analytics", () => {
  const directive = (csp: string, name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `)) ?? "";
  const base = { nonce: "abc", isDev: false, secure: true } as const;

  it("opens no Google address while Analytics is off", () => {
    const csp = buildCsp(base);
    assert.ok(!/google|doubleclick/.test(csp), csp);
    assert.equal(csp, buildCsp({ ...base, analytics: false }));
  });

  it("opens exactly what gtag.js needs while it is on", () => {
    const csp = buildCsp({ ...base, analytics: true });
    assert.equal(directive(csp, "script-src"), "script-src 'self' 'nonce-abc' https://www.googletagmanager.com");
    assert.ok(directive(csp, "connect-src").includes("https://*.google-analytics.com"));
    assert.ok(directive(csp, "connect-src").includes("https://*.analytics.google.com"));
    assert.ok(directive(csp, "img-src").includes("https://www.google-analytics.com"));
  });

  it("still forbids inline scripts, eval, framing and plugins with Analytics on", () => {
    const csp = buildCsp({ ...base, analytics: true });
    assert.ok(!csp.includes("unsafe-inline") && !csp.includes("unsafe-eval"));
    for (const expected of ["frame-src 'none'", "object-src 'none'", "frame-ancestors 'none'", "default-src 'self'"]) {
      assert.ok(csp.split("; ").includes(expected), expected);
    }
  });
});
