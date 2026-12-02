import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_LOCALE, LOCALES, LOCALE_INFO, isLocale, parseLocale } from "./config.ts";
import { formatDate, formatOrdinal, interpolate, languageName, quoteMarks, textDirection, wrapQuote } from "./format.ts";
import { entryLocale, matchLocale, negotiateLocale, parseAcceptLanguage } from "./negotiate.ts";

describe("locales", () => {
  it("offers the eight languages, English first and by default", () => {
    assert.deepEqual([...LOCALES], ["en", "fr", "es", "pt", "de", "it", "ar", "zh"]);
    assert.equal(DEFAULT_LOCALE, "en");
  });

  it("describes every language, and only Arabic runs right to left", () => {
    for (const code of LOCALES) {
      const info = LOCALE_INFO[code];
      assert.equal(info.code, code);
      assert.ok(info.name.length > 0 && info.htmlLang.length > 0 && info.ogLocale.includes("_"), code);
      assert.equal(info.dir, code === "ar" ? "rtl" : "ltr", code);
    }
  });

  it("marks Chinese as Simplified in the markup while the URL stays /zh", () => {
    assert.equal(LOCALE_INFO.zh.htmlLang, "zh-Hans");
  });

  it("only accepts a known language code", () => {
    assert.ok(isLocale("fr"));
    for (const bad of ["FR", "fr-CA", "xx", "", null, undefined, 3, "constructor", "__proto__"]) assert.ok(!isLocale(bad), String(bad));
    assert.equal(parseLocale("ar"), "ar");
    assert.equal(parseLocale("nope"), "en");
    assert.equal(parseLocale(null), "en");
  });
});

describe("Accept-Language negotiation", () => {
  it("reads weights and sorts by them, keeping the written order for equal weights", () => {
    assert.deepEqual(parseAcceptLanguage("fr;q=0.5, de, es;q=0.9"), [
      { tag: "de", q: 1 },
      { tag: "es", q: 0.9 },
      { tag: "fr", q: 0.5 },
    ]);
    assert.deepEqual(parseAcceptLanguage("it, pt").map((p) => p.tag), ["it", "pt"]);
  });

  it("ignores the wildcard, zero weights and malformed entries", () => {
    assert.deepEqual(parseAcceptLanguage("*, fr;q=0, ;q=1, 12!!, de;q=abc"), [{ tag: "de", q: 1 }]);
    assert.deepEqual(parseAcceptLanguage(null), []);
    assert.deepEqual(parseAcceptLanguage(""), []);
  });

  it("reads a bounded part of a hostile header", () => {
    const huge = Array.from({ length: 5000 }, (_, i) => `xx${i}`).join(",");
    assert.ok(parseAcceptLanguage(huge).length <= 24);
  });

  it("matches a region or script to its language", () => {
    assert.equal(matchLocale("en-US"), "en");
    assert.equal(matchLocale("pt-BR"), "pt");
    assert.equal(matchLocale("pt-PT"), "pt");
    assert.equal(matchLocale("zh-CN"), "zh");
    assert.equal(matchLocale("zh-Hant-TW"), "zh");
    assert.equal(matchLocale("ja"), null);
  });

  it("picks the best supported language, else English", () => {
    assert.equal(negotiateLocale("fr-CA,fr;q=0.9,en;q=0.8"), "fr");
    assert.equal(negotiateLocale("ja,ko;q=0.9,de;q=0.5"), "de");
    assert.equal(negotiateLocale("ja,ko"), "en");
    assert.equal(negotiateLocale(null), "en");
    assert.equal(negotiateLocale("ar-EG,ar;q=0.9"), "ar");
  });

  it("prefers the language the visitor chose by hand over the one their browser asks for", () => {
    assert.equal(entryLocale("es", "fr"), "es");
    assert.equal(entryLocale("not-a-locale", "fr"), "fr");
    assert.equal(entryLocale(undefined, "fr"), "fr");
    assert.equal(entryLocale(undefined, undefined), "en");
  });
});

describe("typography", () => {
  it("uses each language's own quotation marks", () => {
    assert.equal(wrapQuote("x", "en"), "“x”");
    assert.equal(wrapQuote("x", "de"), "„x“");
    assert.equal(wrapQuote("x", "es"), "«x»");
    assert.equal(wrapQuote("x", "zh"), "“x”");
    for (const code of LOCALES) assert.equal(quoteMarks(code).length, 2, code);
  });

  it("puts no-break spaces inside French guillemets", () => {
    assert.equal(wrapQuote("x", "fr"), "« x »");
  });

  it("writes a date for the locale, and never shifts the day", () => {
    assert.equal(formatDate("2026-12-02", "en"), "December 2, 2026");
    assert.equal(formatDate("2026-12-02", "fr"), "2 décembre 2026");
    assert.equal(formatDate("2026-12-02", "de"), "2. Dezember 2026");
    assert.match(formatDate("2026-12-02", "zh"), /2026年12月2日/);
    assert.equal(formatDate("2026-01-01", "en"), "January 1, 2026");
    assert.equal(formatDate("not a date", "en"), "not a date");
  });

  it("names a language in the visitor's language, and falls back to the code", () => {
    assert.equal(languageName("la", "en"), "Latin");
    assert.equal(languageName("la", "fr"), "latin");
    assert.match(languageName("lzh", "en"), /Chinese/);
    assert.equal(languageName("!!", "en"), "!!");
    // A language with no name in the visitor's language gets its English name, never a bare code.
    for (const locale of LOCALES) assert.notEqual(languageName("lzh", locale), "lzh", locale);
    for (const locale of LOCALES) assert.notEqual(languageName("la", locale), "la", locale);
  });

  it("gives the same name whatever locale data the engine has (server and browser must agree)", () => {
    const real = Intl.DisplayNames;
    // An engine whose data has no name for the language: it answers with the bare code, as Chrome does for "lzh".
    class BareCodes {
      of(code: string) {
        return code;
      }
    }
    try {
      const withData = LOCALES.map((locale) => languageName("lzh", locale));
      Object.defineProperty(Intl, "DisplayNames", { value: BareCodes, configurable: true, writable: true });
      const withoutData = LOCALES.map((locale) => languageName("lzh", locale));
      assert.deepEqual(withoutData, withData);
      for (const name of withoutData) assert.ok(name.length > 2 && name !== "lzh", name);
      assert.equal(new Set(withoutData).size, LOCALES.length, "each language writes its own");
    } finally {
      Object.defineProperty(Intl, "DisplayNames", { value: real, configurable: true, writable: true });
    }
  });

  it("knows which languages run right to left", () => {
    assert.equal(textDirection("ar"), "rtl");
    assert.equal(textDirection("he-IL"), "rtl");
    assert.equal(textDirection("la"), "ltr");
    assert.equal(textDirection("lzh"), "ltr");
  });

  it("numbers list items with the digits of the locale", () => {
    assert.equal(formatOrdinal(1, "en"), "01");
    assert.equal(formatOrdinal(12, "fr"), "12");
  });

  it("fills placeholders and leaves unknown ones as written", () => {
    assert.equal(interpolate("Added on {date}", { date: "today" }), "Added on today");
    assert.equal(interpolate("{a} {b}", { a: 1 }), "1 {b}");
  });
});
