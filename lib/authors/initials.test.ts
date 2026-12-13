import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { initialsOf } from "./initials.ts";

describe("initialsOf", () => {
  it("takes the first letter of the first and of the last word", () => {
    assert.equal(initialsOf("Jane Austen", "en"), "JA");
    assert.equal(initialsOf("Marcus Tullius Cicero", "en"), "MC");
    assert.equal(initialsOf("Seneca", "en"), "S");
  });

  it("does not take the letters of a suffix", () => {
    assert.equal(initialsOf("Martin Luther King Jr.", "en"), "MK");
    assert.equal(initialsOf("Henry Ford II", "en"), "HF");
  });

  it("skips what is not a letter, and upper-cases for the language", () => {
    assert.equal(initialsOf("“Mark” Twain", "en"), "MT");
    assert.equal(initialsOf("émile zola", "fr"), "ÉZ");
    assert.equal(initialsOf("istanbul", "en"), "I");
  });

  it("gives the first character of a name written without spaces, and the first letter of an Arabic name", () => {
    assert.equal(initialsOf("孔子", "zh"), "孔");
    assert.equal(initialsOf("ابن سينا", "ar"), "اس");
  });

  it("is empty when the name holds no letter", () => {
    assert.equal(initialsOf("", "en"), "");
    assert.equal(initialsOf("123 ?!", "en"), "");
  });
});
