import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ALIGNMENTS,
  BACKGROUNDS,
  DIM_RANGE,
  FONT_CHOICES,
  FONT_LINE_HEIGHTS,
  FONT_WEIGHTS,
  LIMITS,
  SIZE_RANGE,
  clamp,
  contrastRatio,
  dimmedLuminance,
  inferText,
  isAlignment,
  isBackgroundChoice,
  isFontChoice,
  isHexColour,
  limitText,
  lineHeightFor,
  relativeLuminance,
  textColourFor,
} from "./options.ts";

describe("choices", () => {
  it("offers five typefaces, three alignments and five backgrounds, each with settings", () => {
    assert.equal(FONT_CHOICES.length, 5);
    for (const font of FONT_CHOICES) {
      assert.ok(FONT_WEIGHTS[font] >= 400 && FONT_WEIGHTS[font] <= 700, font);
      assert.ok(FONT_LINE_HEIGHTS[font] >= 1 && FONT_LINE_HEIGHTS[font] <= 1.4, font);
    }
    assert.deepEqual([...ALIGNMENTS], ["start", "center", "end"]);
    assert.deepEqual([...BACKGROUNDS], ["paper", "ink", "clay", "color", "image"]);
  });

  it("only accepts a known value", () => {
    assert.ok(FONT_CHOICES.every(isFontChoice) && ALIGNMENTS.every(isAlignment) && BACKGROUNDS.every(isBackgroundChoice));
    for (const bad of ["", "Serif", "left", "constructor", "__proto__", null, undefined, 3]) {
      assert.ok(!isFontChoice(bad) && !isAlignment(bad) && !isBackgroundChoice(bad), String(bad));
    }
  });

  it("starts the size at the largest that fits and never goes below a readable minimum", () => {
    assert.equal(SIZE_RANGE.initial, SIZE_RANGE.max);
    assert.ok(SIZE_RANGE.min >= 30 && SIZE_RANGE.min < SIZE_RANGE.max);
    assert.ok(DIM_RANGE.initial >= DIM_RANGE.min && DIM_RANGE.initial <= DIM_RANGE.max && DIM_RANGE.max <= 90);
  });
});

describe("limits", () => {
  it("clamps a number into a range", () => {
    assert.equal(clamp(5, 0, 10), 5);
    assert.equal(clamp(-5, 0, 10), 0);
    assert.equal(clamp(50, 0, 10), 10);
  });

  it("cuts a text to a number of characters, never in the middle of one", () => {
    assert.equal(limitText("abcdef", 3), "abc");
    assert.equal(limitText("abc", 10), "abc");
    // An emoji is two UTF-16 units: counting characters must not split it.
    assert.equal(limitText("\u{1F600}\u{1F600}\u{1F600}", 2), "\u{1F600}\u{1F600}");
    assert.equal(limitText("", 5), "");
  });

  it("states sensible limits for text, names and images", () => {
    assert.ok(LIMITS.text >= 300 && LIMITS.author <= 120 && LIMITS.source <= 200);
    assert.equal(LIMITS.imageBytes, 15 * 1024 * 1024);
    assert.ok(LIMITS.imageSide >= 2000 && LIMITS.imageSide <= 4000);
  });
});

describe("colours", () => {
  it("accepts only a #rrggbb colour, which is what the browser's picker gives", () => {
    for (const good of ["#000000", "#FFFFFF", "#d61f4b", "#0a0a0a"]) assert.ok(isHexColour(good), good);
    for (const bad of ["", "#fff", "#12345", "#1234567", "red", "rgb(0,0,0)", "#gggggg", "url(x)", "#000000; background:red", null, undefined, 5]) {
      assert.ok(!isHexColour(bad), String(bad));
    }
  });

  it("measures luminance from black to white", () => {
    assert.equal(relativeLuminance("#000000"), 0);
    assert.ok(Math.abs(relativeLuminance("#ffffff") - 1) < 1e-9);
    assert.ok(relativeLuminance("#808080") > 0.2 && relativeLuminance("#808080") < 0.25);
  });

  it("measures contrast as WCAG does", () => {
    assert.ok(Math.abs(contrastRatio(1, 0) - 21) < 1e-9);
    assert.equal(contrastRatio(0.5, 0.5), 1);
    assert.equal(contrastRatio(0, 1), contrastRatio(1, 0));
  });

  it("picks white text on dark backgrounds and black text on light ones", () => {
    assert.equal(textColourFor(relativeLuminance("#000000")), "#ffffff");
    assert.equal(textColourFor(relativeLuminance("#ffffff")), "#0a0a0a");
    assert.equal(textColourFor(relativeLuminance("#d61f4b")), "#ffffff"); // the brand coral, as on the site
    assert.equal(textColourFor(relativeLuminance("#f4f4f5")), "#0a0a0a");
    assert.equal(textColourFor(relativeLuminance("#ffd400")), "#0a0a0a"); // yellow needs dark text
  });

  it("picks the better of black and white on every grey, and never falls below 4.4:1", () => {
    // Around a mid grey (luminance about 0.18) neither black nor white can reach 4.5:1: that is
    // arithmetic, not a defect. The choice must still be the better of the two.
    let worst = Infinity;
    for (let value = 0; value <= 255; value += 5) {
      const hex = `#${value.toString(16).padStart(2, "0").repeat(3)}`;
      const luminance = relativeLuminance(hex);
      const chosen = textColourFor(luminance);
      const other = chosen === "#ffffff" ? "#0a0a0a" : "#ffffff";
      const ratio = contrastRatio(luminance, relativeLuminance(chosen));
      assert.ok(ratio >= contrastRatio(luminance, relativeLuminance(other)), `${hex}: ${chosen} is not the better choice`);
      worst = Math.min(worst, ratio);
    }
    assert.ok(worst >= 4.4, `worst case is ${worst.toFixed(2)}:1`);
  });

  it("darkens an image's luminance by the share of black laid over it", () => {
    assert.equal(dimmedLuminance(0.8, 0), 0.8);
    assert.equal(dimmedLuminance(0.8, 1), 0);
    assert.ok(Math.abs(dimmedLuminance(0.8, 0.5) - 0.4) < 1e-9);
    assert.equal(dimmedLuminance(0.8, 5), 0, "a share above 1 is capped");
    assert.equal(dimmedLuminance(0.8, -1), 0.8, "a negative share is capped");
  });

  it("turns a bright photo dark enough for white text once it is darkened enough", () => {
    const bright = 0.85;
    assert.equal(textColourFor(dimmedLuminance(bright, 0)), "#0a0a0a");
    assert.equal(textColourFor(dimmedLuminance(bright, 0.8)), "#ffffff");
  });
});

describe("guessing the script of a text", () => {
  it("recognises Latin text, with or without accents, and defaults to it", () => {
    for (const text of ["Hello world", "Élégante pensée", "Größe", "", "   ", "1234 !?"]) assert.deepEqual(inferText(text), { lang: "en", dir: "ltr" }, text);
  });

  it("recognises Arabic and writes it right to left", () => {
    assert.deepEqual(inferText("لا تفعل بالآخرين ما لا تحب"), { lang: "ar", dir: "rtl" });
  });

  it("recognises Hebrew and writes it right to left", () => {
    assert.deepEqual(inferText("שלום עולם"), { lang: "he", dir: "rtl" });
  });

  it("recognises Chinese and Japanese", () => {
    assert.deepEqual(inferText("己所不欲，勿施於人。"), { lang: "zh", dir: "ltr" });
    assert.deepEqual(inferText("こんにちは世界"), { lang: "ja", dir: "ltr" });
  });

  it("goes with the script that has the most letters in a mixed text", () => {
    assert.equal(inferText("Quotes هي منصة عالمية للاقتباسات").lang, "ar");
    assert.equal(inferText("The Analects (论语) is a collection of sayings").lang, "en");
  });
});

describe("line height", () => {
  it("gives Arabic and Chinese the room they need, and Latin what the typeface wants", () => {
    assert.equal(lineHeightFor("en", "serif"), FONT_LINE_HEIGHTS.serif);
    assert.equal(lineHeightFor("en", "display"), FONT_LINE_HEIGHTS.display);
    assert.ok(lineHeightFor("ar", "display") >= 1.6);
    assert.ok(lineHeightFor("zh", "serif") >= 1.45);
    assert.ok(lineHeightFor("lzh", "sans") >= 1.45);
    assert.ok(lineHeightFor("he", "sans") >= 1.45);
    assert.ok(lineHeightFor("ja", "hand") >= 1.45);
  });
});
