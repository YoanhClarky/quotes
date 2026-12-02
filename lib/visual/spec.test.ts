import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_QUOTES } from "../quotes/data.ts";
import { toPublicQuote } from "../quotes/types.ts";
import { FONT_WEIGHTS, LIMITS } from "./options.ts";
import { hasNothingToDraw, makeSpec, type CreatorState, type DrawEnvironment } from "./spec.ts";

const [seneca, confucius] = DEMO_QUOTES.map(toPublicQuote);

const env: DrawEnvironment = {
  stacks: { serif: "SERIF", elegant: "ELEGANT", sans: "SANS", hand: "HAND", display: "DISPLAY", serifAr: "SERIF-AR", sansAr: "SANS-AR" },
  presets: {
    paper: { background: "#f4f4f5", foreground: "#0a0a0a" },
    ink: { background: "#0a0a0a", foreground: "#fafafa" },
    clay: { background: "#d61f4b", foreground: "#ffffff" },
  },
};

const base: CreatorState = {
  quote: seneca,
  choice: "en",
  locale: "en",
  ownText: "",
  ownAuthor: "",
  ownSource: "",
  placeholder: "Type or paste your quote",
  elements: { logo: true, quoteMarks: true, author: true, source: true, address: true },
  background: "clay",
  customBackground: "#d61f4b",
  image: null,
  dim: 35,
  customText: false,
  textColour: "#ffffff",
  font: "serif",
  size: 100,
  align: "start",
  format: "square",
  brand: "quotes.codigone.com",
};
const spec = (changes: Partial<CreatorState>, hide = false) => makeSpec({ ...base, ...changes }, env, hide);
const fakeImage = (luminance: number) => ({ bitmap: { width: 10, height: 10 } as ImageBitmap, luminance });

describe("a library quote", () => {
  it("is drawn in the chosen language, with that language's quotation marks and credit", () => {
    const s = spec({ quote: confucius, choice: "fr", locale: "fr" });
    assert.equal(s.quote, `« ${confucius.translations.fr} »`);
    assert.deepEqual(s.credit, { author: "Confucius", source: "Les Entretiens 15.24" });
    assert.equal(s.lang, "fr");
    assert.equal(s.dir, "ltr");
    assert.equal(s.fonts.quote, "SERIF");
    assert.equal(s.fonts.ui, "SANS");
  });

  it("is drawn right to left in Arabic, with the Arabic fonts and Arabic marks", () => {
    const s = spec({ quote: confucius, choice: "ar" });
    assert.equal(s.dir, "rtl");
    assert.equal(s.lang, "ar");
    assert.ok(s.quote.startsWith("«") && s.quote.endsWith("»"));
    assert.equal(s.fonts.quote, "SERIF-AR");
    assert.equal(s.fonts.ui, "SANS-AR", "the author's name is Arabic too");
    assert.ok(s.lineHeight >= 1.6);
  });

  it("uses the Arabic sans face for Arabic text when the sans typeface is chosen", () => {
    assert.equal(spec({ quote: confucius, choice: "ar", font: "sans" }).fonts.quote, "SANS-AR");
  });

  it("keeps the original wording in its own language, and the credit in the visitor's", () => {
    const s = spec({ choice: "original", locale: "de" });
    assert.ok(s.quote.includes("Plura sunt, Lucili"));
    assert.equal(s.lang, "la");
    assert.equal(s.credit.author, "Seneca");
    assert.equal(s.credit.source, "Briefe an Lucilius 13.4");
  });
});

describe("the visitor's own text", () => {
  it("is drawn as typed, with the visitor's author and source, and the interface language's marks", () => {
    const s = spec({ quote: null, ownText: "  Stay hungry.  ", ownAuthor: " Me ", ownSource: "My book", locale: "fr" });
    assert.equal(s.quote, "« Stay hungry. »");
    assert.deepEqual(s.credit, { author: "Me", source: "My book" });
    assert.equal(s.lang, "en");
  });

  it("shows the placeholder while it is empty, and says there is nothing to download", () => {
    const s = spec({ quote: null, ownText: "   \n  " });
    assert.ok(s.quote.includes("Type or paste your quote"));
    assert.ok(hasNothingToDraw({ quote: null, ownText: "   " }));
    assert.ok(!hasNothingToDraw({ quote: null, ownText: "hi" }));
    assert.ok(!hasNothingToDraw({ quote: seneca, ownText: "" }), "a library quote is always something to draw");
  });

  it("recognises Arabic and writes it right to left with Arabic fonts and marks", () => {
    const s = spec({ quote: null, ownText: "لا تؤجل عمل اليوم", ownAuthor: "مثل عربي" });
    assert.equal(s.dir, "rtl");
    assert.equal(s.lang, "ar");
    assert.ok(s.quote.startsWith("«"));
    assert.equal(s.fonts.quote, "SERIF-AR");
    assert.equal(s.fonts.ui, "SANS-AR");
  });

  it("keeps Latin credit in the Latin sans face under Arabic text", () => {
    assert.equal(spec({ quote: null, ownText: "لا تؤجل عمل اليوم", ownAuthor: "Me" }).fonts.ui, "SANS");
  });

  it("recognises Chinese, with Chinese quotation marks and room between lines", () => {
    const s = spec({ quote: null, ownText: "知行合一" });
    assert.equal(s.lang, "zh");
    assert.ok(s.quote.startsWith("“"));
    assert.ok(s.lineHeight >= 1.45);
  });

  it("is cut to the limits, so a pasted novel cannot freeze the page", () => {
    const s = spec({ quote: null, ownText: "x".repeat(LIMITS.text * 5), ownAuthor: "a".repeat(500), ownSource: "s".repeat(500) });
    assert.ok(s.quote.length <= LIMITS.text + 4);
    assert.ok((s.credit.author?.length ?? 0) <= LIMITS.author);
    assert.ok((s.credit.source?.length ?? 0) <= LIMITS.source);
  });

  it("leaves out an author or a source that is left empty", () => {
    assert.deepEqual(spec({ quote: null, ownText: "hi", ownAuthor: "  ", ownSource: "" }).credit, { author: null, source: null });
  });
});

describe("elements", () => {
  it("can each be left out", () => {
    const s = spec({ elements: { logo: false, quoteMarks: false, author: false, source: false, address: false } });
    assert.equal(s.showMark, false);
    assert.equal(s.brand, null);
    assert.deepEqual(s.credit, { author: null, source: null });
    assert.ok(!s.quote.startsWith("“") && !s.quote.endsWith("”"));
  });

  it("are all there by default", () => {
    const s = spec({});
    assert.equal(s.showMark, true);
    assert.equal(s.brand, "quotes.codigone.com");
    assert.equal(s.credit.author, "Seneca");
    assert.ok(s.quote.startsWith("“"));
  });

  it("can be left out one at a time", () => {
    assert.equal(spec({ elements: { ...base.elements, author: false } }).credit.source, "Letters to Lucilius 13.4");
    assert.equal(spec({ elements: { ...base.elements, source: false } }).credit.author, "Seneca");
  });
});

describe("backgrounds and text colour", () => {
  it("uses the ready-made styles with their own text colours", () => {
    assert.deepEqual([spec({ background: "paper" }).background.color, spec({ background: "paper" }).foreground], ["#f4f4f5", "#0a0a0a"]);
    assert.deepEqual([spec({ background: "ink" }).background.color, spec({ background: "ink" }).foreground], ["#0a0a0a", "#fafafa"]);
    assert.deepEqual([spec({ background: "clay" }).background.color, spec({ background: "clay" }).foreground], ["#d61f4b", "#ffffff"]);
  });

  it("uses a colour of the visitor's choice, with text that reads on it", () => {
    assert.deepEqual([spec({ background: "color", customBackground: "#ffd400" }).background.color, spec({ background: "color", customBackground: "#ffd400" }).foreground], ["#ffd400", "#0a0a0a"]);
    assert.equal(spec({ background: "color", customBackground: "#10204b" }).foreground, "#ffffff");
  });

  it("refuses a colour that is not #rrggbb, instead of passing it to the canvas", () => {
    for (const bad of ["red", "#fff", "javascript:alert(1)", "#000000; x", ""]) {
      assert.equal(spec({ background: "color", customBackground: bad }).background.color, "#0a0a0a", bad);
    }
  });

  it("puts a photo behind the text, darkened, and picks the text colour for the darkened photo", () => {
    const bright = fakeImage(0.85);
    const light = spec({ background: "image", image: bright, dim: 0 });
    assert.equal(light.background.image, bright.bitmap);
    assert.equal(light.foreground, "#0a0a0a");
    const dark = spec({ background: "image", image: bright, dim: 80 });
    assert.equal(dark.background.dim, 0.8);
    assert.equal(dark.foreground, "#ffffff");
  });

  it("falls back to the ink style while no photo has been chosen", () => {
    const s = spec({ background: "image", image: null });
    assert.equal(s.background.image, null);
    assert.equal(s.background.color, "#0a0a0a");
  });

  it("lets the visitor choose the text colour, if it is a valid one", () => {
    assert.equal(spec({ customText: true, textColour: "#00ff88" }).foreground, "#00ff88");
    assert.equal(spec({ customText: true, textColour: "nope" }).foreground, "#ffffff", "an invalid one is ignored");
    assert.equal(spec({ customText: false, textColour: "#00ff88" }).foreground, "#ffffff");
  });
});

describe("typeface, size, alignment and format", () => {
  it("draws with the typeface chosen, at its weight", () => {
    for (const font of ["serif", "elegant", "sans", "hand", "display"] as const) {
      const s = spec({ font });
      assert.equal(s.fonts.quote, { serif: "SERIF", elegant: "ELEGANT", sans: "SANS", hand: "HAND", display: "DISPLAY" }[font]);
      assert.equal(s.weight, FONT_WEIGHTS[font]);
    }
  });

  it("passes the size, alignment and format on as they are", () => {
    const s = spec({ size: 60, align: "center", format: "story" });
    assert.equal(s.sizeScale, 0.6);
    assert.equal(s.align, "center");
    assert.equal(s.format, "story");
  });

  it("can leave the quote out while it is being typed on the image", () => {
    assert.equal(spec({}, true).hideQuote, true);
    assert.equal(spec({}).hideQuote, false);
  });
});
