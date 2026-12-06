import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { safeNext } from "./redirects.ts";

describe("safeNext", () => {
  it("keeps a page of this site in the same language, with its query", () => {
    assert.equal(safeNext("/en/create", "en"), "/en/create");
    assert.equal(safeNext("/fr/create?creation=abc", "fr"), "/fr/create?creation=abc");
    assert.equal(safeNext("/en", "en"), "/en");
    assert.equal(safeNext("/ar/account/settings", "ar"), "/ar/account/settings");
  });

  it("refuses another site, however it is written", () => {
    for (const bad of [
      "https://evil.example/en/create",
      "http://evil.example",
      "//evil.example/en/create",
      "/\\evil.example",
      "/en/\\evil.example",
      "/en//evil.example",
      "/en/../../evil",
      "javascript:alert(1)",
      "/en/create@evil.example",
      "///evil.example",
      "/en/x?next=https://evil.example",
      "/en/x%2f%2fevil.example",
      "/en/x%5cevil.example",
    ]) {
      const result = safeNext(bad, "en");
      assert.ok(result === null || (result.startsWith("/en") && !result.includes("evil.example/") && !result.startsWith("//")), `${bad} gave ${result}`);
    }
    assert.equal(safeNext("https://evil.example/en/create", "en"), null);
    assert.equal(safeNext("//evil.example/en/create", "en"), null);
    assert.equal(safeNext("/\\evil.example", "en"), null);
    assert.equal(safeNext("/en/x?next=https://evil.example", "en"), null);
  });

  it("refuses a page of another language, a relative path and anything that is not a string", () => {
    assert.equal(safeNext("/fr/create", "en"), null);
    assert.equal(safeNext("/english/create", "en"), null);
    assert.equal(safeNext("create", "en"), null);
    assert.equal(safeNext("", "en"), null);
    for (const bad of [null, undefined, 3, {}, ["/en/create"]]) assert.equal(safeNext(bad, "en"), null);
  });

  it("refuses control characters and very long values", () => {
    assert.equal(safeNext("/en/create\nSet-Cookie: x=1", "en"), null);
    assert.equal(safeNext("/en/create\u0000", "en"), null);
    assert.equal(safeNext(`/en/${"a".repeat(400)}`, "en"), null);
  });
});
