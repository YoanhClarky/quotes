import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { CHARACTER_IMAGE_ORIGIN } from "./character-origin.ts";
import { characterImageFor, characterImageIn, characterPageUrl, isCharacterImage, type CharacterImage, type CharacterImages } from "./characters.ts";
import { portraitFor } from "./portraits.ts";

const good: CharacterImage = {
  anilist: 40,
  name: "Luffy Monkey",
  work: "ONE PIECE",
  medium: { url: "https://s4.anilist.co/file/anilistcdn/character/medium/b40-MNypXsxSRb1R.png", width: 100, height: 150 },
  large: { url: "https://s4.anilist.co/file/anilistcdn/character/large/b40-MNypXsxSRb1R.png", width: 230, height: 345 },
};

describe("the shape of a character picture record", () => {
  it("accepts a complete record, with or without a work", () => {
    assert.equal(isCharacterImage(good), true);
    assert.equal(isCharacterImage({ ...good, work: null }), true);
  });

  it("refuses what could not be shown safely or correctly", () => {
    const bad: unknown[] = [
      null,
      "text",
      { ...good, anilist: 0 },
      { ...good, anilist: 4.5 },
      { ...good, anilist: "40" },
      { ...good, name: "" },
      { ...good, work: 5 },
      { ...good, large: { ...good.large, url: "https://example.org/file/anilistcdn/character/large/b40-x.png" } },
      { ...good, large: { ...good.large, url: "http://s4.anilist.co/file/anilistcdn/character/large/b40-x.png" } },
      { ...good, large: { ...good.large, url: "https://s4.anilist.co/file/anilistcdn/character/large/../../x.png" } },
      { ...good, large: { ...good.large, url: "https://s4.anilist.co/file/anilistcdn/character/large/b40-x.svg" } },
      { ...good, large: { ...good.large, url: "javascript:alert(1)" } },
      { ...good, medium: { ...good.medium, url: "https://s4.anilist.co/file/anilistcdn/character/medium/default.jpg" } },
      { ...good, medium: { ...good.medium, width: 0 } },
      { ...good, large: { ...good.large, height: 12.5 } },
      { ...good, medium: undefined },
    ];
    for (const record of bad) assert.equal(isCharacterImage(record), false, JSON.stringify(record));
  });

  it("links to the character's page on AniList, and the security policy allows exactly the origin of the pictures", () => {
    assert.equal(characterPageUrl(good), "https://anilist.co/character/40");
    assert.ok(good.medium.url.startsWith(`${CHARACTER_IMAGE_ORIGIN}/`) && good.large.url.startsWith(`${CHARACTER_IMAGE_ORIGIN}/`));
    assert.equal(new URL(CHARACTER_IMAGE_ORIGIN).protocol, "https:");
  });
});

describe("finding the picture of a character", () => {
  const images: CharacterImages = { characters: { "monkey-d-luffy": good, broken: { ...good, anilist: -1 } }, removed: [] };

  it("finds it by slug, and finds nothing for an unknown slug, a malformed record, or a name that is a property of every object", () => {
    assert.equal(characterImageIn(images, "monkey-d-luffy"), good);
    for (const slug of ["nobody-at-all", "broken", "constructor", "__proto__", "toString", "hasOwnProperty"]) assert.equal(characterImageIn(images, slug), null, slug);
  });

  it("stops showing a character as soon as its AniList id is in the removed list", () => {
    assert.equal(characterImageIn({ ...images, removed: [40] }, "monkey-d-luffy"), null);
    assert.equal(characterImageIn({ ...images, removed: [41] }, "monkey-d-luffy"), good);
  });
});

describe("the data file", () => {
  it("holds only valid pictures of manga characters of the catalogue, none of them with a portrait, none of them taken down", async () => {
    const file = JSON.parse(await readFile(new URL("../../data/character-images.json", import.meta.url), "utf8")) as CharacterImages;
    const authors = JSON.parse(await readFile(new URL("../../data/catalogue-authors.v1.json", import.meta.url), "utf8")) as { authors: Array<{ slug: string; category?: string }> };
    // The manga characters of the catalogue: the author file, and the characters that the quote batches add (v8 registered 30).
    const batches = await Promise.all(["v5", "v6", "v7", "v8"].map(async (version) => JSON.parse(await readFile(new URL(`../../data/catalogue-quotes.${version}.json`, import.meta.url), "utf8")) as { authors?: Array<{ slug: string; category?: string }> }));
    const manga = new Set([...authors.authors, ...batches.flatMap((batch) => batch.authors ?? [])].filter((author) => author.category === "manga").map((author) => author.slug));

    assert.ok(Array.isArray(file.removed) && file.removed.every((id) => Number.isInteger(id) && id > 0));
    for (const slug of file.skipped ?? []) {
      assert.ok(manga.has(slug), `${slug} is skipped but is not a manga character of the catalogue`);
      assert.equal(characterImageFor(slug), null, `${slug} is skipped: it has no picture`);
    }
    for (const [slug, image] of Object.entries(file.characters)) {
      assert.ok(manga.has(slug), `${slug} is a manga character of the catalogue`);
      assert.equal(isCharacterImage(image), true, `${slug} is well formed`);
      assert.equal(portraitFor(slug), null, `${slug} is a character: it has no Wikimedia portrait`);
      assert.ok(!file.removed.includes(image.anilist), `${slug} was taken down but is still listed`);
      assert.equal(characterImageFor(slug)?.anilist, image.anilist, slug);
    }
  });
});
