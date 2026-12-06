import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkClaim, normalizeForMatch, numberedParagraphs, parseSourceClaim } from "./gutenberg.ts";

const TEXT = [
  "The Project Gutenberg eBook of A Small Book",
  "",
  "Title: A Small Book",
  "",
  "*** START OF THE PROJECT GUTENBERG EBOOK A SMALL BOOK ***",
  "",
  "CHAPTER I",
  "",
  "It was the best of times,",
  "it was the worst of times --",
  "an age of _wisdom_ and of “foolishness”.",
  "",
  "Second paragraph here.",
  "",
  "*** END OF THE PROJECT GUTENBERG EBOOK A SMALL BOOK ***",
  "",
  "License text that must not count.",
].join("\r\n");

describe("paragraph numbering of a Project Gutenberg text", () => {
  it("counts from the START line, which is paragraph 1, and stops at the END line", () => {
    const paragraphs = numberedParagraphs(TEXT);
    assert.equal(paragraphs.length, 4);
    assert.match(paragraphs[0], /START OF THE PROJECT GUTENBERG EBOOK/);
    assert.equal(paragraphs[1], "CHAPTER I");
    assert.match(paragraphs[2], /^It was the best of times/);
    assert.ok(!paragraphs.some((paragraph) => /License text/.test(paragraph)));
  });

  it("counts every block of a text without markers, from its first line", () => {
    assert.deepEqual(numberedParagraphs("One.\n\nTwo.\n\n\n\nThree."), ["One.", "Two.", "Three."]);
  });
});

describe("what the comparison ignores", () => {
  it("line wrapping, emphasis marks, curly quotes and the style of a dash, but nothing else", () => {
    const paragraph = numberedParagraphs(TEXT)[2];
    const words = "It was the best of times, it was the worst of times — an age of wisdom and of \"foolishness\".";
    assert.equal(normalizeForMatch(words), paragraph);
    assert.notEqual(normalizeForMatch("It was the best of times, it was the best of times"), paragraph);
    assert.notEqual(normalizeForMatch("it was the best of times"), normalizeForMatch("It was the best of times"), "capital letters count");
  });
});

describe("a source reference", () => {
  const reference = "Paragraph 3 in the Project Gutenberg plain text, ebook #829. Book page: https://www.gutenberg.org/ebooks/829; plain text: https://www.gutenberg.org/cache/epub/829/pg829.txt";

  it("is read for its paragraph, its ebook and the text it was counted in", () => {
    assert.deepEqual(parseSourceClaim(reference), { paragraph: 3, ebook: 829, url: "https://www.gutenberg.org/cache/epub/829/pg829.txt" });
    assert.equal(
      parseSourceClaim("Paragraph 284 in the Project Gutenberg plain text, ebook #829. Book page: https://www.gutenberg.org/ebooks/829; source edition: https://raw.githubusercontent.com/GITenberg/Gulliver-s-Travels_829/master/829-0.txt")?.url,
      "https://raw.githubusercontent.com/GITenberg/Gulliver-s-Travels_829/master/829-0.txt",
    );
  });

  it("is nothing for a reference that is not of this kind", () => {
    assert.equal(parseSourceClaim("p. 4"), null);
    assert.equal(parseSourceClaim(undefined), null);
  });

  it("is checked against the paragraph it names, and says where the words really are when it is wrong", () => {
    const paragraphs = numberedParagraphs(TEXT);
    const claim = parseSourceClaim(reference);
    assert.ok(claim);
    assert.deepEqual(checkClaim("It was the best of times,\nit was the worst of times --", paragraphs, claim), { ok: true });
    assert.deepEqual(checkClaim("Second paragraph here.", paragraphs, claim), { ok: false, reason: "the words are in paragraph 4, not 3", foundAt: 4 });
    assert.deepEqual(checkClaim("Words that are nowhere.", paragraphs, claim), { ok: false, reason: "the words are not in the text", foundAt: null });
    assert.deepEqual(checkClaim("anything", paragraphs, { ...claim, paragraph: 99 }), { ok: false, reason: "paragraph 99 does not exist (the text has 4)", foundAt: null });
  });
});
