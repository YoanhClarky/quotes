import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cleanComment, isReviewStatus, MAX_REVIEW_COMMENT, parseRating } from "./reviews.ts";

const char = (code: number) => String.fromCharCode(code);

describe("parseRating", () => {
  it("accepts the whole numbers 1 to 5, as a string or a number", () => {
    for (const rating of [1, 2, 3, 4, 5]) {
      assert.equal(parseRating(rating), rating);
      assert.equal(parseRating(String(rating)), rating);
    }
  });

  it("accepts nothing else", () => {
    for (const bad of [0, 6, -1, 3.5, "3.5", "0", "6", "05", " 3", "3 ", "", "three", "1e0", "0x3", null, undefined, NaN, Infinity, [], {}, true, "３"]) {
      assert.equal(parseRating(bad), null, String(bad));
    }
  });
});

describe("cleanComment", () => {
  it("keeps what was written, and trims its ends", () => {
    assert.deepEqual(cleanComment("  Lovely site.  "), { ok: true, comment: "Lovely site." });
    assert.deepEqual(cleanComment("Très belle idée : j’adore !"), { ok: true, comment: "Très belle idée : j’adore !" });
    assert.deepEqual(cleanComment("好用，谢谢。"), { ok: true, comment: "好用，谢谢。" });
  });

  it("is no comment when there is nothing, or only spaces and line breaks", () => {
    for (const empty of [null, undefined, "", "   ", "\n\n", " \t \n "]) assert.deepEqual(cleanComment(empty), { ok: true, comment: null }, JSON.stringify(empty));
  });

  it("keeps line breaks, with at most one blank line in a row, and unifies them", () => {
    assert.deepEqual(cleanComment("one\r\ntwo\rthree\n\n\n\n\nfour"), { ok: true, comment: "one\ntwo\nthree\n\nfour" });
    assert.deepEqual(cleanComment("line   \nnext"), { ok: true, comment: "line\nnext" });
  });

  it("drops control characters and the marks that hide or reverse writing", () => {
    const dirty = `a${char(0)}b${char(7)}c${char(0x1b)}d${char(0x7f)}e${char(0x85)}f${char(0x200b)}g${char(0x200e)}h${char(0x202e)}i${char(0x2066)}j${char(0xfeff)}k`;
    assert.deepEqual(cleanComment(dirty), { ok: true, comment: "abcdefghijk" });
    // Ordinary spaces, tabs and the letters of every script stay.
    assert.deepEqual(cleanComment("a\tb  c عربي 中文 é"), { ok: true, comment: "a\tb  c عربي 中文 é" });
  });

  it("counts characters, not bytes or UTF-16 units: an emoji is one", () => {
    assert.deepEqual(cleanComment("x".repeat(MAX_REVIEW_COMMENT)), { ok: true, comment: "x".repeat(MAX_REVIEW_COMMENT) });
    assert.deepEqual(cleanComment("x".repeat(MAX_REVIEW_COMMENT + 1)), { ok: false, error: "too_long" });
    const emoji = String.fromCodePoint(0x1f600);
    assert.deepEqual(cleanComment(emoji.repeat(MAX_REVIEW_COMMENT)), { ok: true, comment: emoji.repeat(MAX_REVIEW_COMMENT) });
    assert.deepEqual(cleanComment(emoji.repeat(MAX_REVIEW_COMMENT + 1)), { ok: false, error: "too_long" });
  });

  it("measures after cleaning: padding is not counted", () => {
    assert.deepEqual(cleanComment(`${" ".repeat(1000)}ok${" ".repeat(1000)}`), { ok: true, comment: "ok" });
  });

  it("refuses what is not text", () => {
    for (const bad of [42, {}, [], true]) assert.deepEqual(cleanComment(bad), { ok: false, error: "too_long" });
  });

  it("does not touch markup: it is only ever shown as text", () => {
    assert.deepEqual(cleanComment("<script>alert(1)</script> & <b>bold</b>"), { ok: true, comment: "<script>alert(1)</script> & <b>bold</b>" });
  });
});

describe("isReviewStatus", () => {
  it("knows the three statuses and nothing else", () => {
    for (const status of ["pending", "published", "hidden"]) assert.ok(isReviewStatus(status));
    for (const bad of ["", "Published", "approved", "constructor", null, undefined, 1]) assert.ok(!isReviewStatus(bad), String(bad));
  });
});
