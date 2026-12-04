import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "./config.ts";
import { formatCount } from "./format.ts";

describe("formatCount", () => {
  it("prefixes counts with a plus sign in every site locale", () => {
    for (const locale of LOCALES) {
      assert.ok(formatCount(300, locale).includes("+"), `${locale} positive sign`);
      assert.ok(formatCount(0, locale).includes("+"), `${locale} zero sign`);
    }
  });

  it("keeps English grouping separators", () => {
    assert.equal(formatCount(1_200, "en"), "+1,200");
  });
});
