import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cleanTitle, defaultTitle, designFromSettings, parseDesign, settingsFromDesign, type CreationDesign } from "./design.ts";

const own: CreationDesign = {
  v: 1,
  quoteId: null,
  choice: "original",
  own: { text: "Know thyself.", author: "Socrates", source: "" },
  elements: { logo: true, quoteMarks: true, author: true, source: true, address: true },
  background: "clay",
  customBackground: "#d61f4b",
  dim: 35,
  customText: false,
  textColour: "#ffffff",
  font: "serif",
  size: 100,
  align: "start",
  format: "square",
};
const library: CreationDesign = { ...own, quoteId: "q_abcdefghij", choice: "fr", own: { text: "", author: "", source: "" } };

/** A copy with one thing changed, as a loose object so the tests can break the shape. */
const changed = (base: CreationDesign, patch: Record<string, unknown>) => ({ ...base, ...patch });

describe("parseDesign", () => {
  it("accepts a design with a text of the person's own, and one that points at a library quote", () => {
    assert.deepEqual(parseDesign(own), own);
    assert.deepEqual(parseDesign(library), library);
  });

  it("survives a trip through JSON, which is how it is stored and sent", () => {
    assert.deepEqual(parseDesign(JSON.parse(JSON.stringify(own))), own);
  });

  it("refuses anything that is not an object, and a design of another version", () => {
    for (const bad of [null, undefined, "x", 3, [], [own], true]) assert.equal(parseDesign(bad), null);
    assert.equal(parseDesign(changed(own, { v: 2 })), null);
    assert.equal(parseDesign(changed(own, { v: "1" })), null);
  });

  it("refuses a field that is not listed, and one that is missing", () => {
    assert.equal(parseDesign(changed(own, { isAdmin: true })), null);
    const withoutSize = Object.fromEntries(Object.entries(own).filter(([key]) => key !== "size"));
    assert.equal(parseDesign(withoutSize), null);
    assert.equal(parseDesign(changed(own, { elements: { ...own.elements, extra: true } })), null);
    assert.equal(parseDesign(changed(own, { own: { ...own.own, extra: "x" } })), null);
  });

  it("refuses a quote id that is not one, and a wording that is not a site language", () => {
    for (const quoteId of ["q_short", "Q_ABCDEFGHIJ", "../etc/passwd", "q_abcdefghij; DROP", 5, undefined]) assert.equal(parseDesign(changed(library, { quoteId })), null, String(quoteId));
    for (const choice of ["klingon", "", 3, null, "__proto__"]) assert.equal(parseDesign(changed(own, { choice })), null, String(choice));
  });

  it("refuses colours that are not #rrggbb, and unknown fonts, alignments, formats and backgrounds", () => {
    for (const customBackground of ["red", "#fff", "#gggggg", "javascript:alert(1)", 0xff0000]) assert.equal(parseDesign(changed(own, { customBackground })), null);
    assert.equal(parseDesign(changed(own, { textColour: "url(x)" })), null);
    assert.equal(parseDesign(changed(own, { font: "comic" })), null);
    assert.equal(parseDesign(changed(own, { align: "justify" })), null);
    assert.equal(parseDesign(changed(own, { format: "billboard" })), null);
    assert.equal(parseDesign(changed(own, { background: "gradient" })), null);
  });

  it("keeps the colours in lower case", () => {
    assert.equal(parseDesign(changed(own, { customBackground: "#D61F4B", textColour: "#FFFFFF" }))?.customBackground, "#d61f4b");
    assert.equal(parseDesign(changed(own, { textColour: "#ABCDEF" }))?.textColour, "#abcdef");
  });

  it("refuses numbers that are not whole or outside their range", () => {
    for (const size of [39, 101, 60.5, "60", NaN, Infinity, null]) assert.equal(parseDesign(changed(own, { size })), null, String(size));
    for (const dim of [-1, 81, 1.5, "35"]) assert.equal(parseDesign(changed(own, { dim })), null, String(dim));
    assert.equal(parseDesign(changed(own, { size: 40, dim: 0 }))?.size, 40);
    assert.equal(parseDesign(changed(own, { size: 100, dim: 80 }))?.dim, 80);
  });

  it("refuses a flag that is not a boolean", () => {
    assert.equal(parseDesign(changed(own, { customText: "yes" })), null);
    assert.equal(parseDesign(changed(own, { elements: { ...own.elements, logo: 1 } })), null);
  });

  it("refuses an own text that is empty, and ignores any text sent along with a library quote", () => {
    assert.equal(parseDesign(changed(own, { own: { text: "   ", author: "", source: "" } })), null);
    const smuggled = parseDesign(changed(library, { own: { text: "Buy my stuff", author: "Me", source: "http://spam" } }));
    assert.deepEqual(smuggled?.own, { text: "", author: "", source: "" });
  });

  it("cuts texts at the creator's own limits", () => {
    const long = parseDesign(changed(own, { own: { text: "x".repeat(900), author: "a".repeat(200), source: "s".repeat(300) } }));
    assert.equal(long?.own.text.length, 600);
    assert.equal(long?.own.author.length, 80);
    assert.equal(long?.own.source.length, 120);
  });

  it("does not trust a prototype: __proto__ and constructor are not fields", () => {
    const polluted = JSON.parse(`{"__proto__": {"x": 1}, "v": 1}`);
    assert.equal(parseDesign(polluted), null);
    assert.equal(({} as Record<string, unknown>).x, undefined);
  });

  it("a background of 'image' is allowed: it records that a photo was used, which is not stored", () => {
    assert.equal(parseDesign(changed(own, { background: "image" }))?.background, "image");
  });
});

describe("titles", () => {
  it("builds a default from the start of the person's own text, and none for a library quote", () => {
    assert.equal(defaultTitle(own), "Know thyself.");
    assert.equal(defaultTitle(library), null);
    const long = changed(own, { own: { text: `${"word ".repeat(30)}`, author: "", source: "" } }) as CreationDesign;
    assert.ok(([...(defaultTitle(long) ?? "")].length) <= 60);
    assert.ok(defaultTitle(long)?.endsWith("…"));
  });

  it("cleans a title: spaces collapsed, control characters removed, 80 characters at most", () => {
    assert.equal(cleanTitle("  A   title\n\twith  space "), "A title with space");
    assert.equal(cleanTitle("a\u0000b"), "a b");
    assert.equal(cleanTitle("x".repeat(200))?.length, 80);
    assert.equal(cleanTitle("   "), null);
    assert.equal(cleanTitle(null), null);
    assert.equal(cleanTitle(undefined), null);
  });
});

describe("designFromSettings and settingsFromDesign", () => {
  const settings = {
    quoteId: null,
    choice: "original" as const,
    ownText: "Know thyself.",
    ownAuthor: "Socrates",
    ownSource: "",
    elements: { logo: true, quoteMarks: false, author: true, source: true, address: true },
    background: "color" as const,
    customBackground: "#AABBCC",
    dim: 35,
    customText: true,
    textColour: "#112233",
    font: "hand" as const,
    size: 70,
    align: "center" as const,
    format: "story" as const,
  };

  it("turns what the creator holds into a design that passes the check", () => {
    const design = designFromSettings(settings);
    assert.deepEqual(parseDesign(design), design);
    assert.equal(design.customBackground, "#aabbcc");
    assert.equal(design.format, "story");
  });

  it("round-trips: a saved design comes back to the same settings", () => {
    const back = settingsFromDesign(designFromSettings(settings), []);
    const { photoLost, ...rest } = back;
    assert.equal(photoLost, false);
    assert.deepEqual(rest, { ...settings, customBackground: "#aabbcc", textColour: "#112233" });
  });

  it("keeps a library quote's id and drops the text typed while it was chosen", () => {
    const design = designFromSettings({ ...settings, quoteId: "q_abcdefghij", choice: "fr", ownText: "left over" });
    assert.equal(design.quoteId, "q_abcdefghij");
    assert.deepEqual(design.own, { text: "", author: "", source: "" });
    assert.ok(parseDesign(design));
  });

  it("falls back to the first available quote when the one saved is gone, or to own text when there are none", () => {
    const saved = designFromSettings({ ...settings, quoteId: "q_abcdefghij", choice: "fr" });
    assert.equal(settingsFromDesign(saved, ["q_abcdefghij", "q_zzzzzzzzzz"]).quoteId, "q_abcdefghij");
    assert.equal(settingsFromDesign(saved, ["q_zzzzzzzzzz"]).quoteId, "q_zzzzzzzzzz");
    assert.equal(settingsFromDesign(saved, []).quoteId, null);
  });

  it("brings a photo background back as a plain style, and says that a photo was lost", () => {
    const saved = designFromSettings({ ...settings, background: "image" });
    const back = settingsFromDesign(saved, []);
    assert.equal(back.background, "clay");
    assert.equal(back.photoLost, true);
    assert.equal(settingsFromDesign(designFromSettings(settings), []).photoLost, false);
  });

  it("cuts texts at the creator's limits", () => {
    const design = designFromSettings({ ...settings, ownText: "x".repeat(900), ownAuthor: "a".repeat(200), ownSource: "s".repeat(300) });
    assert.deepEqual([design.own.text.length, design.own.author.length, design.own.source.length], [600, 80, 120]);
  });
});
