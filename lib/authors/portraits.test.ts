import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { objectUrl } from "../storage/s3.ts";
import { PORTRAIT_BUCKET, PORTRAIT_ORIGIN, PORTRAIT_REGION } from "./portrait-origin.ts";
import { avatarUrl, isPortrait, portraitCreditName, portraitFor, portraitSameAs, portraitUrl, type Portrait } from "./portraits.ts";

const good: Portrait = {
  key: "authors/jane-austen-3f2a9c1d.jpg",
  width: 500,
  height: 645,
  wikidata: "Q36322",
  wikipedia: "Jane Austen",
  file: "CassandraAusten-JaneAusten(c.1810) hires.jpg",
  page: "https://commons.wikimedia.org/wiki/File:CassandraAusten-JaneAusten(c.1810)_hires.jpg",
  licence: { kind: "public-domain", label: "Public domain", url: null },
  credit: "Cassandra Austen",
  sha256: "a".repeat(64),
};

describe("the shape of a portrait record", () => {
  it("accepts a complete record", () => {
    assert.equal(isPortrait(good), true);
    assert.equal(isPortrait({ ...good, wikipedia: null, credit: null, licence: { kind: "cc-by", label: "CC BY 2.5", url: "https://creativecommons.org/licenses/by/2.5" } }), true);
  });

  it("refuses what could not be shown safely or correctly", () => {
    const bad: unknown[] = [
      null,
      "text",
      { ...good, key: "../authors/jane-austen-3f2a9c1d.jpg" },
      { ...good, key: "authors/jane-austen.jpg" },
      { ...good, key: "other/jane-austen-3f2a9c1d.jpg" },
      { ...good, key: "authors/Jane-3f2a9c1d.jpg" },
      { ...good, key: "authors/jane-austen-3f2a9c1d.svg" },
      { ...good, width: 0 },
      { ...good, height: 12.5 },
      { ...good, wikidata: "36322" },
      { ...good, page: "https://example.org/wiki/File:x.jpg" },
      { ...good, page: "javascript:alert(1)" },
      { ...good, licence: { kind: "cc-by-nc", label: "CC BY-NC", url: null } },
      { ...good, licence: { kind: "cc-by", label: "CC BY", url: "javascript:alert(1)" } },
      { ...good, sha256: "xyz" },
      { ...good, credit: 5 },
    ];
    for (const record of bad) assert.equal(isPortrait(record), false, JSON.stringify(record));
  });
});

describe("where the pictures are", () => {
  it("builds the address from the bucket, the same one the S3 client builds, and the security policy allows exactly its origin", () => {
    assert.equal(portraitUrl(good), objectUrl({ bucket: PORTRAIT_BUCKET, region: PORTRAIT_REGION }, good.key));
    assert.ok(portraitUrl(good).startsWith(`${PORTRAIT_ORIGIN}/`));
    assert.equal(new URL(PORTRAIT_ORIGIN).protocol, "https:");
  });

  it("finds no portrait for an author without one, nor for a name that is a property of every object", () => {
    for (const slug of ["nobody-at-all", "constructor", "__proto__", "toString", "hasOwnProperty"]) assert.equal(portraitFor(slug), null, slug);
  });
});

describe("the small picture for lists", () => {
  const avatar = { key: "authors/jane-austen-avatar-0a1b2c3d.jpg", width: 160, height: 160, source: good.sha256 };

  it("accepts a record with an avatar cut from its picture, and refuses a malformed one", () => {
    assert.equal(isPortrait({ ...good, avatar }), true);
    const bad: unknown[] = [
      { ...good, avatar: "x" },
      { ...good, avatar: { ...avatar, key: "authors/jane-austen-0a1b2c3d.jpg" } },
      { ...good, avatar: { ...avatar, key: "../authors/jane-austen-avatar-0a1b2c3d.jpg" } },
      { ...good, avatar: { ...avatar, key: "authors/jane-austen-avatar-0a1b2c3d.png" } },
      { ...good, avatar: { ...avatar, width: 0 } },
      { ...good, avatar: { ...avatar, source: "xyz" } },
    ];
    for (const record of bad) assert.equal(isPortrait(record), false, JSON.stringify(record));
  });

  it("shows the avatar when it was cut from this picture, and the picture itself otherwise", () => {
    assert.equal(avatarUrl({ ...good, avatar }), `${PORTRAIT_ORIGIN}/${avatar.key}`);
    assert.equal(avatarUrl(good), portraitUrl(good));
    assert.equal(avatarUrl({ ...good, avatar: { ...avatar, source: "b".repeat(64) } }), portraitUrl(good), "a replaced picture does not keep its old avatar");
  });
});

describe("credit and links", () => {
  it("names the maker of the picture, and nobody when the credit names nobody", () => {
    assert.equal(portraitCreditName(good), "Cassandra Austen");
    for (const credit of [null, "", "  ", "Unknown author", "unknown", "Anonymous"]) assert.equal(portraitCreditName({ credit }), null, String(credit));
  });

  it("links to Wikipedia (when the page exists) and Wikidata", () => {
    assert.deepEqual(portraitSameAs(good), ["https://en.wikipedia.org/wiki/Jane_Austen", "https://www.wikidata.org/wiki/Q36322"]);
    assert.deepEqual(portraitSameAs({ ...good, wikipedia: null }), ["https://www.wikidata.org/wiki/Q36322"]);
    assert.equal(portraitSameAs({ ...good, wikipedia: "AC/DC (band)" })[0], "https://en.wikipedia.org/wiki/AC%2FDC_(band)");
  });
});

describe("the data file the site reads", () => {
  it("holds only valid records, each under the slug its key is named after, with a unique picture", async () => {
    const file = JSON.parse(await readFile(new URL("../../data/author-portraits.json", import.meta.url), "utf8")) as { version: number; portraits: Record<string, unknown> };
    assert.equal(file.version, 1);
    const seen = new Set<string>();
    for (const [slug, record] of Object.entries(file.portraits)) {
      assert.ok(isPortrait(record), `${slug} is not a valid record`);
      assert.ok((record as Portrait).key.startsWith(`authors/${slug}-`), `${slug}: the key is not named after the author`);
      assert.ok(!seen.has((record as Portrait).key), `${slug}: key used twice`);
      seen.add((record as Portrait).key);
      assert.deepEqual(portraitFor(slug), record);
    }
  });

  it("has an avatar for every portrait, cut from the picture it sits beside, and a unique one", async () => {
    const file = JSON.parse(await readFile(new URL("../../data/author-portraits.json", import.meta.url), "utf8")) as { portraits: Record<string, Portrait> };
    const seen = new Set<string>();
    for (const [slug, record] of Object.entries(file.portraits)) {
      assert.ok(record.avatar, `${slug} has no avatar (npm run authors:avatars)`);
      assert.equal(record.avatar.source, record.sha256, `${slug}: the avatar was cut from another picture (npm run authors:avatars)`);
      assert.ok(record.avatar.key.startsWith(`authors/${slug}-avatar-`), slug);
      assert.ok(!seen.has(record.avatar.key), `${slug}: avatar key used twice`);
      seen.add(record.avatar.key);
    }
  });

  it("never holds a character or an author the catalogue says is alive", async () => {
    const file = JSON.parse(await readFile(new URL("../../data/author-portraits.json", import.meta.url), "utf8")) as { portraits: Record<string, unknown> };
    const catalogue = JSON.parse(await readFile(new URL("../../data/catalogue-authors.v1.json", import.meta.url), "utf8")) as unknown;
    const authors = (Array.isArray(catalogue) ? catalogue : (catalogue as { authors: unknown[] }).authors) as Array<{ slug: string; category: string; years: { en: string } }>;
    const characters = new Set(["fiction", "manga", "comics", "mythology"]);
    for (const slug of Object.keys(file.portraits)) {
      const author = authors.find((candidate) => candidate.slug === slug);
      if (author === undefined) continue;
      assert.ok(!characters.has(author.category), `${slug} is a character`);
      assert.ok(!/present/i.test(author.years.en), `${slug} is alive`);
    }
  });
});
