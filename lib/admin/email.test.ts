import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { looksLikeEmail } from "./store.ts";

const char = (code: number) => String.fromCharCode(code);

describe("looksLikeEmail", () => {
  it("accepts an ordinary address, loosely: it only has to catch typos", () => {
    for (const good of ["ada@example.test", "a.b+c@sub.example.co.uk", "x@y.z", "o'brien@example.test", "\u00e9l\u00e8ve@exemple.fr"]) assert.ok(looksLikeEmail(good), good);
  });

  it("refuses what is not one", () => {
    for (const bad of ["", "ada", "ada@", "@example.test", "ada@example", "a b@example.test", "ada@@example.test", `${"a".repeat(250)}@x.yz`]) assert.ok(!looksLikeEmail(bad), bad);
  });

  it("refuses a control character: a NUL in an address would reach the database, which refuses it with an error", () => {
    for (const code of [0, 1, 7, 10, 13, 27, 127, 133]) assert.ok(!looksLikeEmail(`a${char(code)}b@example.test`), String(code));
    assert.ok(!looksLikeEmail(`ada@example.test${char(0)}`));
    assert.ok(!looksLikeEmail(`ada@exam${char(0)}ple.test`));
  });
});
