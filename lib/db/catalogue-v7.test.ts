import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { parseCatalogueImport } from "./import.ts";

const read = async (name: string) => parseCatalogueImport(JSON.parse(await readFile(new URL(`../../data/${name}`, import.meta.url), "utf8")));
const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

/** A reference to the public page the line was checked on: the Wikiquote page of the work, in the address form the site shows. */
const WIKIQUOTE = /Checked on https:\/\/en\.wikiquote\.org\/wiki\/[^\s]+\.$/;

describe("catalogue batch v7: short famous lines of manga characters, each checked on a public Wikiquote page", () => {
  it("is a well formed, published, fully translated batch whose authors and themes exist", async () => {
    const batch = await read("catalogue-quotes.v7.json");
    const earlier = await Promise.all(["v1", "v2", "v3", "v4", "v5", "v6"].map((version) => read(`catalogue-quotes.${version}.json`)));
    const authors = await read("catalogue-authors.v1.json");
    const themes = await read("catalogue-themes.v1.json");
    const manga = new Set(
      [...authors.authors, ...earlier.flatMap((document) => document.authors)].filter((author) => author.category === "manga").map((author) => author.slug),
    );
    const themeSlugs = new Set(themes.themes.map((theme) => theme.slug));
    const taken = new Set(earlier.flatMap((document) => document.quotes).map((quote) => `${quote.author}\u0000${normalize(quote.text)}`));
    const seen = new Set<string>();

    assert.equal(batch.quotes.length, 68);
    for (const quote of batch.quotes) {
      const label = `${quote.author}: ${quote.text.slice(0, 40)}`;
      assert.equal(quote.status, "published", label);
      assert.equal(quote.language, "en", `${label} the lines are the English dub wording`);
      assert.ok(manga.has(quote.author), `${label} is a manga character already in the catalogue`);
      assert.ok(themeSlugs.has(quote.theme), `${label} theme exists`);
      assert.ok(quote.text.length >= 25 && quote.text.length <= 400, `${label} length ${quote.text.length}`);
      assert.doesNotMatch(quote.text, /\.\.\.|…|\[|\]/, `${label} is one uninterrupted passage`);
      assert.doesNotMatch(quote.text, /--/, `${label} writes its dash as a dash, not as two hyphens`);
      assert.doesNotMatch(quote.text, /\(\d+\)/, `${label} keeps the episode number of the page out of the line`);
      assert.deepEqual(Object.keys(quote.translations).sort(), ["ar", "de", "en", "es", "fr", "it", "pt", "zh"], label);
      assert.equal(quote.translations[quote.language as "en"], quote.text, `${label} the original language is the text itself`);
      assert.match(quote.translations.ar ?? "", /\p{Script=Arabic}/u, `${label} Arabic`);
      assert.match(quote.translations.zh ?? "", /\p{Script=Han}/u, `${label} Chinese`);
      for (const [locale, translation] of Object.entries(quote.translations)) {
        assert.ok(translation && translation.trim().length > 0, `${label} ${locale}`);
        assert.equal(translation, translation.trim(), `${label} ${locale} is trimmed`);
        assert.doesNotMatch(translation, /\?{2,}/, `${label} ${locale} has placeholder question marks`);
        assert.doesNotMatch(translation, /[\r\n]/, `${label} ${locale} is one line`);
        // The original keeps its own punctuation; the translations made for the site use none.
        if (locale !== quote.language) assert.doesNotMatch(translation, /[–—]/, `${label} ${locale} has a long dash`);
      }

      assert.ok(quote.source?.title.en, `${label} has a source title`);
      assert.match(quote.source?.reference ?? "", WIKIQUOTE, `${label} names the Wikiquote page it was checked on`);
      // The page shows the title and the reference one after the other ("One Piece anime, English dub, season 1, episode 4 ..."), so the reference continues the title.
      assert.match(quote.source?.reference ?? "", /^(?:anime|manga|film|line listed under)\b/, `${label} says where in the work the line is`);

      const signature = `${quote.author}\u0000${normalize(quote.text)}`;
      assert.ok(!seen.has(signature), `${label} appears twice in the batch`);
      assert.ok(!taken.has(signature), `${label} is already in an earlier batch`);
      seen.add(signature);
    }
  });

  it("can be imported by the same rules as every other batch (no theme, author or locale the importer refuses)", async () => {
    const batch = await read("catalogue-quotes.v7.json");
    assert.deepEqual([batch.themes.length, batch.authors.length], [0, 0], "a quotes-only batch: authors and themes are already there");
  });
});
