import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES } from "../i18n/config.ts";
import { DEMO_QUOTES } from "../quotes/data.ts";
import { toPublicQuote } from "../quotes/types.ts";
import { LOGO_MARK_BOUNDS, LOGO_MARK_PATHS } from "../brand.ts";
import { availableTextChoices, creditFor, isTextChoice, resolveVisualText } from "./choice.ts";
import {
  VISUAL_FORMATS,
  VISUAL_FORMAT_KEYS,
  VISUAL_STYLES,
  isVisualFormat,
  isVisualStyle,
  visualFileName,
} from "./formats.ts";
import { fitSmallText, fitText, segments, wrapLines, type Measure } from "./layout.ts";

/** Every character is half a font size wide: simple, and the same in every script. */
const measureAt = (size: number): Measure => (text) => Array.from(text).length * size * 0.5;
const at10 = measureAt(10); // 5 px per character

const [seneca, confucius] = DEMO_QUOTES.map(toPublicQuote);

describe("formats", () => {
  it("offers square, portrait, story and landscape at the sizes social networks ask for", () => {
    assert.deepEqual(VISUAL_FORMAT_KEYS, ["square", "portrait", "story", "landscape"]);
    assert.deepEqual(
      VISUAL_FORMAT_KEYS.map((key) => `${VISUAL_FORMATS[key].width}x${VISUAL_FORMATS[key].height}`),
      ["1080x1080", "1080x1350", "1080x1920", "1920x1080"],
    );
  });

  it("states a ratio that matches each size", () => {
    for (const key of VISUAL_FORMAT_KEYS) {
      const { width, height, ratio } = VISUAL_FORMATS[key];
      const [w, h] = ratio.split(":").map(Number);
      assert.equal(width * h, height * w, key);
    }
  });

  it("only accepts known styles and formats", () => {
    assert.ok(VISUAL_STYLES.every(isVisualStyle));
    assert.ok(VISUAL_FORMAT_KEYS.every(isVisualFormat));
    for (const bad of ["", "Square", "constructor", "__proto__", "toString", null, undefined, 3]) {
      assert.ok(!isVisualFormat(bad), String(bad));
      assert.ok(!isVisualStyle(bad), String(bad));
    }
  });

  it("names the file safely whatever the id", () => {
    assert.equal(visualFileName("q_4h8w2nzk6e", "ink", "story"), "quotes-q_4h8w2nzk6e-ink-story.png");
    assert.equal(visualFileName("../../etc/passwd", "paper", "square"), "quotes-etcpasswd-paper-square.png");
    assert.equal(visualFileName("", "clay", "portrait"), "quotes-quote-clay-portrait.png");
    assert.match(visualFileName("Q_ÀB c!", "paper", "landscape"), /^quotes-[a-z0-9_]*-paper-landscape\.png$/);
  });
});

describe("brand mark", () => {
  it("has two strokes inside its stated bounds, which fit the 32-unit box", () => {
    assert.equal(LOGO_MARK_PATHS.length, 2);
    const { x, y, width, height } = LOGO_MARK_BOUNDS;
    assert.ok(x >= 0 && y >= 0 && x + width <= 32 && y + height <= 32);
  });
});

describe("line breaking", () => {
  it("breaks between words so each line fits", () => {
    const lines = wrapLines("the quick brown fox jumps over the lazy dog", 100, at10, "en");
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(at10(line) <= 100, line);
    assert.equal(lines.join(" "), "the quick brown fox jumps over the lazy dog");
  });

  it("keeps a short text on one line and returns nothing for an empty one", () => {
    assert.deepEqual(wrapLines("short", 100, at10, "en"), ["short"]);
    assert.deepEqual(wrapLines("   ", 100, at10, "en"), []);
  });

  it("collapses runs of spaces, but keeps the line breaks the visitor typed", () => {
    assert.deepEqual(wrapLines("a   b   c", 1000, at10, "en"), ["a b c"]);
    assert.deepEqual(wrapLines("roses are red\nviolets are blue", 1000, at10, "en"), ["roses are red", "violets are blue"]);
    assert.deepEqual(wrapLines("a\r\nb\rc", 1000, at10, "en"), ["a", "b", "c"]);
  });

  it("keeps a blank line between two verses, and drops blank lines at the start and the end", () => {
    assert.deepEqual(wrapLines("one\n\ntwo", 1000, at10, "en"), ["one", "", "two"]);
    assert.deepEqual(wrapLines("\n\n  one  \n\n", 1000, at10, "en"), ["one"]);
    assert.deepEqual(wrapLines("\n \n", 1000, at10, "en"), []);
  });

  it("wraps each paragraph on its own", () => {
    const lines = wrapLines("the quick brown fox jumps\nover the lazy dog", 60, at10, "en");
    assert.ok(lines.length >= 3);
    assert.ok(lines.every((line) => at10(line) <= 60));
    assert.equal(lines.join(" ").replace(/ +/g, " "), "the quick brown fox jumps over the lazy dog");
  });

  it("cuts a word wider than the line between characters instead of running off the image", () => {
    const lines = wrapLines("supercalifragilisticexpialidocious", 50, at10, "en");
    assert.ok(lines.length > 1);
    for (const line of lines) assert.ok(at10(line) <= 50, line);
    assert.equal(lines.join(""), "supercalifragilisticexpialidocious");
  });

  it("never starts a line with closing punctuation", () => {
    // 8 characters fit a line of 40 px: "hello" then "," must stay together even if it is too wide.
    const lines = wrapLines("abcdefgh, ijklmnop, qrstuvwx.", 40, at10, "en");
    for (const line of lines) assert.doesNotMatch(line, /^[,.;:!?]/, JSON.stringify(lines));
  });

  it("breaks Chinese, which has no spaces, and keeps the full stop off the start of a line", () => {
    const text = "自己不想要的，不要强加给别人。";
    const lines = wrapLines(text, 50, at10, "zh");
    assert.ok(lines.length > 1);
    assert.equal(lines.join(""), text);
    for (const line of lines) assert.doesNotMatch(line, /^[，。、；：！？]/, JSON.stringify(lines));
  });

  it("breaks Arabic at its words and loses nothing", () => {
    const text = "لا تفعل بالآخرين ما لا تحب أن يُفعل بك.";
    const lines = wrapLines(text, 90, at10, "ar");
    assert.ok(lines.length > 1);
    assert.equal(lines.join(" "), text);
  });

  it("splits text into segments that join back to the original", () => {
    for (const [text, locale] of [["Hello, world", "en"], ["自己不想要的", "zh"], ["لا تفعل", "ar"]] as const) {
      assert.equal(segments(text, locale).join(""), text);
    }
  });
});

describe("fitting text to a box", () => {
  const base = { text: "Do not do to others what you would not want done to yourself.", locale: "en", lineHeight: 1.2, measureAt };

  it("picks the largest size that fits, and it really fits", () => {
    const result = fitText({ ...base, maxWidth: 400, maxHeight: 300, minSize: 10, maxSize: 200 });
    assert.ok(result.fits);
    assert.ok(result.lines.length * result.step <= 300);
    // One size larger would not fit.
    const larger = fitText({ ...base, maxWidth: 400, maxHeight: 300, minSize: result.size + 1, maxSize: result.size + 1 });
    assert.ok(!larger.fits);
  });

  it("uses the maximum size for a text that is short for the box", () => {
    const result = fitText({ ...base, text: "Hi", maxWidth: 1000, maxHeight: 1000, minSize: 10, maxSize: 90 });
    assert.equal(result.size, 90);
    assert.deepEqual(result.lines, ["Hi"]);
  });

  it("shrinks for a long text and for a narrow box", () => {
    const roomy = fitText({ ...base, maxWidth: 800, maxHeight: 400, minSize: 10, maxSize: 200 });
    const tight = fitText({ ...base, maxWidth: 200, maxHeight: 400, minSize: 10, maxSize: 200 });
    assert.ok(tight.size < roomy.size);
  });

  it("reports when nothing fits instead of pretending", () => {
    const result = fitText({ ...base, maxWidth: 30, maxHeight: 20, minSize: 20, maxSize: 60 });
    assert.equal(result.fits, false);
    assert.equal(result.size, 20);
  });

  it("gives Arabic and Chinese the room they need with a taller line height", () => {
    const latin = fitText({ ...base, maxWidth: 400, maxHeight: 200, minSize: 10, maxSize: 200 });
    const tall = fitText({ ...base, lineHeight: 1.6, maxWidth: 400, maxHeight: 200, minSize: 10, maxSize: 200 });
    assert.ok(tall.size <= latin.size);
  });
});

describe("small text on the image (author, source, address)", () => {
  const fit = (text: string, size = 40, maxLines = 2, maxWidth = 400, locale = "en") => fitSmallText({ text, locale, size, maxLines, maxWidth, measureAt });
  const widest = (result: { size: number; lines: string[] }) => Math.max(...result.lines.map((line) => measureAt(result.size)(line)));

  it("leaves a line that fits alone", () => {
    assert.deepEqual(fit("Letters to Lucilius"), { size: 40, lines: ["Letters to Lucilius"] });
  });

  it("makes a line that is a little too long a little smaller, on one line", () => {
    const result = fit("A".repeat(24)); // 480 px at 40, 360 px at 30
    assert.equal(result.lines.length, 1);
    assert.ok(result.size < 40 && result.size >= 30, `size ${result.size}`);
    assert.ok(widest(result) <= 400);
  });

  it("puts a line that is much too long on two lines at the full size, rather than shrinking it to nothing", () => {
    const result = fit("Meditations Book IV shortness of life"); // 37 characters: 740 px at 40, 555 px at 30, so one line is out
    assert.equal(result.lines.length, 2);
    assert.equal(result.size, 40);
    assert.ok(widest(result) <= 400);
    assert.equal(result.lines.join(" "), "Meditations Book IV shortness of life", "nothing is lost");
  });

  it("cuts what does not fit even on two lines at the smallest size, and says so with an ellipsis", () => {
    const text = "word ".repeat(60).trim();
    const result = fit(text);
    assert.equal(result.lines.length, 2);
    assert.equal(result.size, 30);
    assert.ok(result.lines[1].endsWith("…"));
    assert.ok(widest(result) <= 400, `${widest(result)} px`);
  });

  it("never lets one very long word, or Chinese with no spaces, run past the width", () => {
    for (const text of ["N".repeat(300), "论语为政篇第二子曰吾十有五而志于学三十而立四十而不惑五十而知天命六十而耳顺七十而从心所欲不逾矩".repeat(3)]) {
      for (const maxLines of [1, 2, 3]) {
        const result = fit(text, 40, maxLines, 400, "zh");
        assert.ok(result.lines.length >= 1 && result.lines.length <= maxLines, `${maxLines} lines allowed, ${result.lines.length} used`);
        assert.ok(widest(result) <= 400, `${widest(result)} px for ${text.slice(0, 10)}`);
        assert.ok(result.lines.at(-1)?.endsWith("…"));
      }
    }
  });

  it("with one line allowed, shrinks and then cuts", () => {
    const result = fit("Jean-Baptiste Poquelin, called Moliere, playwright and actor of the troupe", 40, 1);
    assert.equal(result.lines.length, 1);
    assert.equal(result.size, 30);
    assert.ok(result.lines[0].endsWith("…") && widest(result) <= 400);
  });

  it("ignores blank text and runs of spaces", () => {
    assert.deepEqual(fit("   ").lines, []);
    assert.deepEqual(fit("a    b\n c").lines, ["a b c"]);
  });

  it("is exact at the edge: a line exactly as wide as the space still fits at full size", () => {
    assert.deepEqual(fit("A".repeat(20)), { size: 40, lines: ["A".repeat(20)] }); // 20 * 20 px = 400 px
  });
});

describe("which text goes on the image", () => {
  it("offers the original first, then every language the quote is translated into", () => {
    for (const quote of [seneca, confucius]) {
      assert.deepEqual(availableTextChoices(quote), ["original", ...LOCALES]);
    }
    assert.deepEqual(availableTextChoices({ ...seneca, translations: { en: "x", de: "y" } }), ["original", "en", "de"]);
  });

  it("recognises a valid choice and nothing else", () => {
    assert.ok(isTextChoice("original") && isTextChoice("ar") && isTextChoice("zh"));
    for (const bad of ["", "xx", "Original", "constructor", "__proto__", null, undefined, 1]) assert.ok(!isTextChoice(bad), String(bad));
  });

  it("gives a translation with its language, direction and quotation marks", () => {
    const arabic = resolveVisualText(confucius, "ar", "en");
    assert.equal(arabic.text, confucius.translations.ar);
    assert.equal(arabic.dir, "rtl");
    assert.equal(arabic.lang, "ar");
    assert.equal(arabic.marksLocale, "ar");
    assert.equal(arabic.creditLocale, "ar");
    const chinese = resolveVisualText(confucius, "zh", "en");
    assert.equal(chinese.lang, "zh-Hans");
    assert.equal(chinese.dir, "ltr");
  });

  it("gives the original with its own language, and the credit in the visitor's language", () => {
    const latin = resolveVisualText(seneca, "original", "fr");
    assert.equal(latin.text, seneca.text);
    assert.equal(latin.lang, "la");
    assert.equal(latin.dir, "ltr");
    assert.equal(latin.marksLocale, "en");
    assert.equal(latin.creditLocale, "fr");
  });

  it("falls back to English, then to the original, when a translation is missing", () => {
    const onlyEnglish = { ...seneca, translations: { en: "English only" } };
    const fallback = resolveVisualText(onlyEnglish, "de", "de");
    assert.equal(fallback.text, "English only");
    assert.equal(fallback.lang, "en");
    const nothing = { ...seneca, translations: {} };
    assert.equal(resolveVisualText(nothing, "de", "de").text, seneca.text);
  });

  it("writes the author and the source in the chosen language", () => {
    assert.deepEqual(creditFor(seneca, "fr"), { author: "Sénèque", source: "Lettres à Lucilius 13.4" });
    assert.deepEqual(creditFor(confucius, "zh"), { author: "孔子", source: "《论语》 15.24" });
    assert.equal(creditFor({ ...seneca, source: null }, "en").source, null);
  });
});
