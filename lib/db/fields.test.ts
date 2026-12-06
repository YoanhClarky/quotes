import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { encodingProblem, hasControlCharacter, text, withoutControls } from "./fields.ts";

const REPLACEMENT = String.fromCharCode(0xfffd);

describe("encodingProblem", () => {
  it("recognises the accents that became question marks, in every language that uses them", () => {
    for (const damaged of [
      "Zum Gl?ck haben wir so etwas nie kennengelernt",
      "C?est heureusement quelque chose",
      "Quand on souffre beaucoup, on ne peut pas appr?cier les bienfaits",
      "Felizmente, n?o conhecemos algo assim",
      "?tre ou ne pas ?tre",
      "L?immaginazione dev?essere libera",
      "Por suerte, a?o tras a?o",
    ]) {
      assert.equal(encodingProblem(damaged), "question_mark", damaged);
    }
  });

  it("recognises the replacement character a wrongly read file leaves", () => {
    assert.equal(encodingProblem(`Zum Gl${REPLACEMENT}ck`), "replacement");
    assert.equal(encodingProblem(`${REPLACEMENT}`), "replacement");
  });

  it("leaves real questions, and every kind of honest text, alone", () => {
    for (const fine of [
      "Know thyself.",
      "Who am I? Who are you?",
      "Pourquoi ? Parce que.",
      "¿Quién eres? ¡Dime!",
      "Wer bin ich?",
      "Is it true?",
      "What? No! Really?",
      "Le bon sens est la chose du monde la mieux partagée.",
      "Zum Glück haben wir so etwas nie kennengelernt; doch es muss ein Leben voller Elend sein.",
      "孔子曰：学而时习之，不亦说乎？",
      "ما هو الزمن؟",
      "C’est la vie, n’est-ce pas ?",
      "Why?\n\nBecause.",
      "(really?) yes",
      "Is it 5? 6?",
    ]) {
      assert.equal(encodingProblem(fine), null, fine);
    }
  });

  it("does not claim to catch a damaged word that ends in the question mark: that cannot be told from a question", () => {
    assert.equal(encodingProblem("Un caf? chaud"), null);
  });
});

describe("text()", () => {
  it("refuses a damaged text with a message that says what happened and what to do", () => {
    assert.throws(() => text("Zum Gl?ck", "quotes[3].translations.de"), /quotes\[3\]\.translations\.de looks damaged.*UTF-8/);
    assert.throws(() => text(`Gl${REPLACEMENT}ck`, "quotes[0].text"), /looks damaged/);
  });

  it("still accepts and trims a good text, and still refuses an empty one", () => {
    assert.equal(text("  Glück  ", "x"), "Glück");
    assert.throws(() => text("   ", "x"), /non-empty string/);
  });
});

describe("control characters", () => {
  const char = (code: number) => String.fromCharCode(code);

  it("knows them: the C0 controls, DEL and the C1 controls, but not a tab or a line break", () => {
    for (const code of [0, 1, 7, 8, 11, 12, 14, 27, 31, 127, 128, 133, 159]) assert.ok(hasControlCharacter(`a${char(code)}b`), String(code));
    for (const code of [9, 10, 13, 32, 160, 233]) assert.ok(!hasControlCharacter(`a${char(code)}b`), String(code));
    assert.ok(!hasControlCharacter(""));
    assert.ok(!hasControlCharacter("Gl\u00fcck, \u4e2d\u6587, \u0639\u0631\u0628\u064a, \ud83d\ude00"));
  });

  it("removes them and keeps the rest as it was", () => {
    assert.equal(withoutControls(`a${char(0)}b${char(7)}c${char(127)}d${char(133)}e`), "abcde");
    assert.equal(withoutControls("one two"), "one two");
    const poem = `line one${char(10)}line two${char(9)}tabbed`;
    assert.equal(withoutControls(poem), poem, "line breaks and tabs are text");
    assert.equal(withoutControls(`one${char(10)}two${char(13)}${char(10)}three`, false), "one two  three", "one line: a line break becomes a space");
  });

  it("is refused by text(), so a JSON import says so instead of failing in the database", () => {
    assert.throws(() => text(`a${char(0)}b`, "quotes[0].text"), /quotes\[0\]\.text contains a control character.*UTF-8/);
    assert.equal(text(`a${char(10)}b`, "x"), `a${char(10)}b`, "a line break is fine");
  });
});
