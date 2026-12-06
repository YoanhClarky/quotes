import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { quoteHash } from "../db/import.ts";
import { textKey, VariantIndex } from "./variants.ts";

describe("textKey", () => {
  it("ignores punctuation, quote marks, apostrophes, case and spacing", () => {
    const same = ["Hello, world.", "hello world", "  HELLO   WORLD!! ", "“Hello, world”", "Hello—world"];
    for (const text of same) assert.equal(textKey(text), "helloworld", text);
    assert.equal(textKey("L'amour n’est pas"), textKey("L amour nest pas"));
    assert.equal(textKey("Well-known"), textKey("well known"));
  });

  it("ignores accents, and Arabic vowel marks", () => {
    assert.equal(textKey("Été à la mer"), textKey("ete a la mer"));
    assert.equal(textKey("العَرَبِيّة"), textKey("العربية"));
  });

  it("keeps letters of every script, so other languages are compared as written", () => {
    assert.equal(textKey("孔子：学而时习之。"), "孔子学而时习之");
    assert.notEqual(textKey("学而"), textKey("教而"));
  });

  it("keeps digits and tells different texts apart", () => {
    assert.notEqual(textKey("Route 66"), textKey("Route 67"));
    assert.notEqual(textKey("To be or not to be"), textKey("To be and not to be"));
  });

  it("is empty for a text with no letter or digit", () => {
    assert.equal(textKey("?!... —"), "");
  });
});

describe("VariantIndex", () => {
  const original = {
    id: "q_aaaaaaaaaa",
    language: "en",
    text: "Know thyself.",
    hash: quoteHash({ author: "socrates", language: "en", text: "Know thyself." }),
    translations: { fr: "Connais-toi toi-même.", es: "Conócete a ti mismo." },
  };
  const index = new VariantIndex();
  index.add("socrates", original);
  const hashOf = (author: string, language: string, text: string) => quoteHash({ author, language, text });

  it("finds the same quote written with other punctuation, by the same author in the same language", () => {
    const text = "Know thyself!";
    assert.deepEqual(index.find("socrates", "en", textKey(text), hashOf("socrates", "en", text)), { id: "q_aaaaaaaaaa", relation: "same" });
  });

  it("does not report an exact duplicate: the database already skips and counts it", () => {
    const text = "  KNOW   thyself. ";
    assert.equal(index.find("socrates", "en", textKey(text), hashOf("socrates", "en", text)), null);
  });

  it("finds a text that is already the translation of one of the author's quotes, in that language", () => {
    const text = "Connais toi toi meme";
    assert.deepEqual(index.find("socrates", "fr", textKey(text), hashOf("socrates", "fr", text)), { id: "q_aaaaaaaaaa", relation: "translation", locale: "fr" });
  });

  it("is about the same author and the same language only", () => {
    const text = "Know thyself!";
    assert.equal(index.find("plato", "en", textKey(text), hashOf("plato", "en", text)), null);
    assert.equal(index.find("socrates", "de", textKey(text), hashOf("socrates", "de", text)), null);
    const french = "Connais-toi toi-même";
    assert.equal(index.find("socrates", "en", textKey(french), hashOf("socrates", "en", french)), null, "a French text under language en is not that translation");
  });

  it("never matches a text with nothing to compare", () => {
    assert.equal(index.find("socrates", "en", "", hashOf("socrates", "en", "?!")), null);
  });

  it("when two stored quotes share a key, an exact match on either still counts as exact", () => {
    const twin = new VariantIndex();
    twin.add("a", { id: "q_1111111111", language: "en", text: "Hi there", hash: hashOf("a", "en", "Hi there"), translations: {} });
    twin.add("a", { id: "q_2222222222", language: "en", text: "Hi, there!", hash: hashOf("a", "en", "Hi, there!"), translations: {} });
    assert.equal(twin.find("a", "en", textKey("Hi, there!"), hashOf("a", "en", "Hi, there!")), null);
    assert.deepEqual(twin.find("a", "en", textKey("hi there?"), hashOf("a", "en", "hi there?")), { id: "q_1111111111", relation: "same" });
  });
});
