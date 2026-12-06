import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { MAX_COLLECTIONS, MAX_CREATIONS, MAX_PUBLIC_LINKS } from "./config.ts";
import {
  AccountError,
  MAX_PUBLIC_IMAGE_BYTES,
  MAX_THUMBNAIL_BYTES,
  PUBLIC_SLUG,
  createCollection,
  deleteCollection,
  deleteCreation,
  getCreation,
  getPublicCreation,
  getPublicImage,
  getThumbnail,
  listCollections,
  listCreations,
  listPublicCreations,
  moveCreation,
  publishCreation,
  renameCollection,
  saveCreation,
  takeDownPublicCreation,
  unpublishCreation,
} from "./creations.ts";
import type { CreationDesign } from "./design.ts";
import { CHROME_JPEG, CHROME_PNG, ihdr, makePng, pngChunk, PNG_SIGNATURE } from "./image-fixtures.ts";
import { sanitizeJpeg } from "./image-safety.ts";

const skip = TEST_DATABASE_URL === undefined;

const design = (text = "Know thyself."): CreationDesign => ({
  v: 1,
  quoteId: null,
  choice: "original",
  own: { text, author: "Socrates", source: "" },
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
});

/**
 * Real images: a JPEG as Chrome writes it, whose quantisation table is changed by `variant` so that two
 * differ and both are still valid, and a one-colour PNG of the given width.
 */
const jpeg = (variant = 0): Buffer => {
  const copy = Buffer.from(CHROME_JPEG);
  const table = copy.indexOf(Buffer.from([0xff, 0xdb]));
  copy[table + 12] = 20 + variant;
  return copy;
};
const png = (width = 40): Buffer => makePng(width, 30);
const kinds = (file: Buffer): string[] => {
  const types: string[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) types.push(file.toString("latin1", at + 4, at + 8));
  return types;
};

async function rejection(work: Promise<unknown>): Promise<AccountError> {
  try {
    await work;
  } catch (error) {
    assert.ok(error instanceof AccountError, `expected an AccountError, got ${String(error)}`);
    return error;
  }
  assert.fail("expected an AccountError");
}

describe("creations and collections against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  let ada: string;
  let bob: string;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });
  beforeEach(async () => {
    await schema.pool.query("TRUNCATE users CASCADE");
    const insert = async (email: string) =>
      (await schema.pool.query("INSERT INTO users (email, display_name, password_hash, email_verified_at) VALUES ($1, 'T', 'x', now()) RETURNING id", [email])).rows[0].id as string;
    ada = await insert("ada@example.test");
    bob = await insert("bob@example.test");
  });

  const db = () => schema.pool;

  describe("saving", () => {
    it("saves a creation, checked and normalised, and gives it back", async () => {
      const { id } = await saveCreation(db(), ada, { design: { ...design(), customBackground: "#D61F4B" }, title: "  My   first " });
      const found = await getCreation(db(), ada, id);
      assert.equal(found?.title, "My first");
      assert.equal(found?.design.customBackground, "#d61f4b");
      assert.equal(found?.collectionId, null);
      assert.equal(found?.publicSlug, null);
    });

    it("refuses a design that is not one, and stores nothing", async () => {
      assert.equal((await rejection(saveCreation(db(), ada, { design: { v: 1 } }))).code, "design");
      assert.equal((await rejection(saveCreation(db(), ada, { design: "not even an object" }))).code, "design");
      assert.equal(Number((await db().query("SELECT count(*) FROM creations")).rows[0].count), 0);
    });

    it("keeps a thumbnail only if it is a small JPEG, judged by its bytes", async () => {
      const { id } = await saveCreation(db(), ada, { design: design(), thumbnail: jpeg() });
      assert.deepEqual(await getThumbnail(db(), ada, id), sanitizeJpeg(jpeg()), "what is stored is the rebuilt file");
      assert.equal((await rejection(saveCreation(db(), ada, { design: design(), thumbnail: png() }))).code, "image", "a PNG is not a thumbnail");
      assert.equal((await rejection(saveCreation(db(), ada, { design: design(), thumbnail: Buffer.from("<script>alert(1)</script>") }))).code, "image");
      assert.equal((await rejection(saveCreation(db(), ada, { design: design(), thumbnail: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]) }))).code, "image", "the first bytes of a JPEG are not a JPEG");
      assert.equal((await rejection(saveCreation(db(), ada, { design: design(), thumbnail: Buffer.concat([jpeg(), Buffer.alloc(MAX_THUMBNAIL_BYTES)]) }))).code, "image", "too big");
    });

    it("stores a thumbnail without the metadata it came with, and without anything after its end", async () => {
      const segment = (marker: number, payload: string) => Buffer.concat([Buffer.from([0xff, marker, 0, 2 + payload.length]), Buffer.from(payload, "latin1")]);
      const withExtras = Buffer.concat([
        jpeg().subarray(0, 2),
        segment(0xe1, "Exif\0\0GPS 48.85N 2.35E secret"),
        segment(0xfe, "<script>alert(1)</script>"),
        jpeg().subarray(2),
        Buffer.from("<html><script>alert(2)</script>"),
      ]);
      const { id } = await saveCreation(db(), ada, { design: design(), thumbnail: withExtras });
      const stored = (await getThumbnail(db(), ada, id)) as Buffer;
      for (const leaked of ["GPS", "Exif", "<script>", "<html>"]) assert.ok(!stored.includes(leaked), `${leaked} must not be stored`);
      assert.deepEqual(stored, sanitizeJpeg(jpeg()));
    });

    it("an edit replaces the settings, keeps the thumbnail it was not sent a new one for, and replaces it when sent one", async () => {
      const { id } = await saveCreation(db(), ada, { design: design("One"), thumbnail: jpeg(1) });
      await saveCreation(db(), ada, { id, design: design("Two") });
      assert.equal((await getCreation(db(), ada, id))?.design.own.text, "Two");
      assert.deepEqual(await getThumbnail(db(), ada, id), sanitizeJpeg(jpeg(1)));
      await saveCreation(db(), ada, { id, design: design("Two"), thumbnail: jpeg(3) });
      assert.deepEqual(await getThumbnail(db(), ada, id), sanitizeJpeg(jpeg(3)));
      assert.equal(Number((await db().query("SELECT count(*) FROM creations")).rows[0].count), 1);
    });

    it("never touches somebody else's creation, and treats a malformed id as not found", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      assert.equal((await rejection(saveCreation(db(), bob, { id, design: design("Hijacked") }))).code, "not_found");
      assert.equal((await getCreation(db(), ada, id))?.design.own.text, "Know thyself.");
      assert.equal(await getCreation(db(), bob, id), null);
      assert.equal(await getThumbnail(db(), bob, id), null);
      assert.equal((await rejection(saveCreation(db(), ada, { id: "not-a-uuid", design: design() }))).code, "not_found");
      assert.equal(await getCreation(db(), ada, "'; DROP TABLE creations; --"), null);
    });

    it("puts a creation in a collection of its own, makes one on the way, and reuses one that has the name", async () => {
      const first = await saveCreation(db(), ada, { design: design("A"), newCollectionName: " Quotes   for  Mondays " });
      const collections = await listCollections(db(), ada);
      assert.deepEqual(collections.map((collection) => [collection.name, collection.count]), [["Quotes for Mondays", 1]]);
      assert.equal(first.collectionId, collections[0].id);
      const second = await saveCreation(db(), ada, { design: design("B"), newCollectionName: "QUOTES FOR MONDAYS" });
      assert.equal(second.collectionId, first.collectionId);
      assert.equal((await listCollections(db(), ada))[0].count, 2);
    });

    it("refuses a collection that is somebody else's", async () => {
      const theirs = await createCollection(db(), bob, "Bob's");
      assert.equal((await rejection(saveCreation(db(), ada, { design: design(), collectionId: theirs.id }))).code, "not_found");
      assert.equal(Number((await db().query("SELECT count(*) FROM creations")).rows[0].count), 0);
    });

    it(`stops at ${MAX_CREATIONS} creations a person`, async () => {
      await db().query(`INSERT INTO creations (user_id, design) SELECT $1, '{"v":1}'::jsonb FROM generate_series(1, $2)`, [ada, MAX_CREATIONS]);
      const error = await rejection(saveCreation(db(), ada, { design: design() }));
      assert.equal(error.code, "limit_creations");
      assert.equal(error.detail, MAX_CREATIONS);
      // Another person is not affected, and editing an existing one is still possible.
      await saveCreation(db(), bob, { design: design() });
    });
  });

  describe("collections", () => {
    it("creates, renames and lists them, sorted by name and with counts", async () => {
      const zebra = await createCollection(db(), ada, "Zebra");
      await createCollection(db(), ada, "apple");
      await renameCollection(db(), ada, zebra.id, "  Zoo  ");
      assert.deepEqual((await listCollections(db(), ada)).map((collection) => collection.name), ["apple", "Zoo"]);
      assert.deepEqual(await listCollections(db(), bob), []);
    });

    it("refuses an empty name, a name over 60 characters, a duplicate (in any case), and somebody else's collection", async () => {
      assert.equal((await rejection(createCollection(db(), ada, "   "))).code, "collection_name");
      assert.equal((await rejection(createCollection(db(), ada, "x".repeat(61)))).code, "collection_name");
      const one = await createCollection(db(), ada, "Same");
      assert.equal((await rejection(createCollection(db(), ada, "SAME"))).code, "collection_exists");
      await createCollection(db(), bob, "Same");
      const other = await createCollection(db(), ada, "Other");
      assert.equal((await rejection(renameCollection(db(), ada, other.id, "same"))).code, "collection_exists");
      assert.equal((await rejection(renameCollection(db(), bob, one.id, "Mine now"))).code, "not_found");
      assert.equal((await rejection(deleteCollection(db(), bob, one.id))).code, "not_found");
    });

    it(`stops at ${MAX_COLLECTIONS} collections a person`, async () => {
      await db().query("INSERT INTO collections (user_id, name) SELECT $1, 'c' || n FROM generate_series(1, $2) AS n", [ada, MAX_COLLECTIONS]);
      assert.equal((await rejection(createCollection(db(), ada, "One too many"))).code, "limit_collections");
    });

    it("deleting a collection keeps its creations, outside any collection", async () => {
      const { id } = await saveCreation(db(), ada, { design: design(), newCollectionName: "Temp" });
      const [collection] = await listCollections(db(), ada);
      await deleteCollection(db(), ada, collection.id);
      assert.equal((await getCreation(db(), ada, id))?.collectionId, null);
      assert.deepEqual(await listCollections(db(), ada), []);
    });
  });

  describe("the gallery", () => {
    it("lists newest first with a title, filters by collection or none, and paginates", async () => {
      const a = await saveCreation(db(), ada, { design: design("Alpha text"), newCollectionName: "Mine" });
      await saveCreation(db(), ada, { design: design("Beta text"), title: "Given title" });
      await saveCreation(db(), ada, { design: design("Gamma text"), collectionId: a.collectionId });
      await db().query("UPDATE creations SET updated_at = now() - (random() * interval '1 hour')");
      await db().query("UPDATE creations SET updated_at = now() WHERE design->'own'->>'text' = 'Gamma text'");

      const all = await listCreations(db(), ada, { collection: "all", page: 1, pageSize: 2 });
      assert.equal(all.total, 3);
      assert.equal(all.items[0].title, "Gamma text", "newest first, title from the text");
      assert.equal((await listCreations(db(), ada, { collection: "all", page: 2, pageSize: 2 })).items.length, 1);
      assert.equal((await listCreations(db(), ada, { collection: a.collectionId as string, page: 1, pageSize: 10 })).total, 2);
      const unsorted = await listCreations(db(), ada, { collection: "none", page: 1, pageSize: 10 });
      assert.deepEqual(unsorted.items.map((item) => item.title), ["Given title"]);
      assert.equal((await listCreations(db(), ada, { collection: "not-a-uuid", page: 1, pageSize: 10 })).total, 0);
      assert.equal((await listCreations(db(), bob, { collection: "all", page: 1, pageSize: 10 })).total, 0, "nobody sees another's");
    });

    it("leaves out a row whose settings are not a valid design instead of breaking the page", async () => {
      await saveCreation(db(), ada, { design: design() });
      await db().query(`INSERT INTO creations (user_id, design) VALUES ($1, '{"v": 0, "junk": true}')`, [ada]);
      const list = await listCreations(db(), ada, { collection: "all", page: 1, pageSize: 10 });
      assert.equal(list.items.length, 1);
    });

    it("moves a creation into one of the person's collections and out again, never into another's", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      const mine = await createCollection(db(), ada, "Mine");
      const theirs = await createCollection(db(), bob, "Theirs");
      await moveCreation(db(), ada, id, mine.id);
      assert.equal((await getCreation(db(), ada, id))?.collectionId, mine.id);
      assert.equal((await rejection(moveCreation(db(), ada, id, theirs.id))).code, "not_found");
      assert.equal((await getCreation(db(), ada, id))?.collectionId, mine.id);
      assert.equal((await rejection(moveCreation(db(), bob, id, theirs.id))).code, "not_found");
      await moveCreation(db(), ada, id, null);
      assert.equal((await getCreation(db(), ada, id))?.collectionId, null);
    });

    it("deletes a creation, only the person's own", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      assert.equal((await rejection(deleteCreation(db(), bob, id))).code, "not_found");
      await deleteCreation(db(), ada, id);
      assert.equal(await getCreation(db(), ada, id), null);
      assert.equal((await rejection(deleteCreation(db(), ada, id))).code, "not_found");
    });
  });

  describe("the public link", () => {
    it("makes a link from a PNG, keeps its address when the image is refreshed, and shows nothing about the person", async () => {
      const { id } = await saveCreation(db(), ada, { design: design("Public words"), title: "Shown" });
      const first = await publishCreation(db(), ada, id, png(50));
      assert.match(first.slug, PUBLIC_SLUG);
      const again = await publishCreation(db(), ada, id, png(90));
      assert.equal(again.slug, first.slug);

      const page = await getPublicCreation(db(), first.slug);
      assert.equal(page?.title, "Shown");
      assert.equal(page?.design.own.text, "Public words");
      assert.deepEqual(Object.keys(page ?? {}).sort(), ["design", "publishedAt", "slug", "title"], "no user id, no name, no e-mail");
      const stored = (await getPublicImage(db(), first.slug))?.image as Buffer;
      assert.equal(stored.readUInt32BE(16), 90, "the refreshed image is the one that is shown");
      assert.equal((await getCreation(db(), ada, id))?.publicSlug, first.slug);
    });

    it("refuses an image that is not a PNG, or too big, and a creation that is not the person's", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      assert.equal((await rejection(publishCreation(db(), ada, id, jpeg()))).code, "image");
      assert.equal((await rejection(publishCreation(db(), ada, id, Buffer.from("<html>")))).code, "image");
      assert.equal((await rejection(publishCreation(db(), ada, id, Buffer.concat([png(), Buffer.alloc(MAX_PUBLIC_IMAGE_BYTES)])))).code, "image");
      assert.equal((await rejection(publishCreation(db(), ada, id, Buffer.concat([PNG_SIGNATURE, Buffer.from("<html><script>alert(1)</script>")])))).code, "image", "the first bytes of a PNG are not a PNG");
      assert.equal((await rejection(publishCreation(db(), bob, id, png()))).code, "not_found");
      assert.equal((await getCreation(db(), ada, id))?.publicSlug, null);
    });

    it("stores a rebuilt PNG: the pixels the browser drew, and nothing it was sent besides them", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      const base = png(60);
      const hostile = Buffer.concat([
        base.subarray(0, 33), // signature and header
        pngChunk("tEXt", Buffer.from("Comment\0<script>alert(1)</script>")),
        pngChunk("eXIf", Buffer.from("GPS 48.85N 2.35E")),
        base.subarray(33), // the pixels and the end
        Buffer.from("<html><script>alert(2)</script>PK\x03\x04"),
      ]);
      const { slug } = await publishCreation(db(), ada, id, hostile);
      const stored = (await getPublicImage(db(), slug))?.image as Buffer;
      assert.deepEqual(kinds(stored), ["IHDR", "IDAT", "IEND"]);
      for (const leaked of ["<script>", "<html>", "GPS", "PK\x03\x04", "tEXt", "eXIf"]) assert.ok(!stored.includes(leaked), `${leaked} must not be stored`);
      assert.deepEqual(stored.subarray(8, 33), pngChunk("IHDR", ihdr(60, 30)).subarray(0, 25));
    });

    it("keeps a real browser's PNG, and the database holds nothing in these columns that is not an image", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      const { slug } = await publishCreation(db(), ada, id, CHROME_PNG);
      assert.deepEqual(kinds((await getPublicImage(db(), slug))?.image as Buffer), ["IHDR", "IDAT", "IEND"]);
      // Whatever the code does, the constraints answer for the table.
      await assert.rejects(db().query("UPDATE creations SET public_image = '\\x3c68746d6c3e3c68746d6c3e' WHERE id = $1", [id]), /creations_public_image_is_png/);
      await assert.rejects(db().query("UPDATE creations SET public_image = $2 WHERE id = $1", [id, Buffer.concat([PNG_SIGNATURE, Buffer.alloc(2_000_001)])]), /creations_public_image_is_png/);
      await assert.rejects(db().query("UPDATE creations SET thumbnail = '\\x3c68746d6c3e' WHERE id = $1", [id]), /creations_thumbnail_is_small_jpeg/);
      await assert.rejects(db().query("UPDATE creations SET thumbnail = $2 WHERE id = $1", [id, Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(81_920)])]), /creations_thumbnail_is_small_jpeg/);
    });

    it(`limits the public links one person has at once to ${MAX_PUBLIC_LINKS}: a refresh and a stopped link still work`, async () => {
      const ids: string[] = [];
      for (let index = 0; index < MAX_PUBLIC_LINKS + 1; index++) ids.push((await saveCreation(db(), ada, { design: design(`Number ${index}`) })).id);
      for (const id of ids.slice(0, MAX_PUBLIC_LINKS)) await publishCreation(db(), ada, id, png());
      const over = await rejection(publishCreation(db(), ada, ids[MAX_PUBLIC_LINKS], png()));
      assert.equal(over.code, "limit_public");
      assert.equal(over.detail, MAX_PUBLIC_LINKS);
      await publishCreation(db(), ada, ids[0], png(70)); // one that is already public may be refreshed
      await unpublishCreation(db(), ada, ids[1]);
      await publishCreation(db(), ada, ids[MAX_PUBLIC_LINKS], png()); // room again
      await publishCreation(db(), bob, (await saveCreation(db(), bob, { design: design("Bob's") })).id, png()); // the limit is per person
    });

    it("stops being public when the person unpublishes, and then the address is gone", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      const { slug } = await publishCreation(db(), ada, id, png());
      assert.equal((await rejection(unpublishCreation(db(), bob, id))).code, "not_found");
      assert.ok(await getPublicCreation(db(), slug), "still public: Bob could not stop it");
      await unpublishCreation(db(), ada, id);
      assert.equal(await getPublicCreation(db(), slug), null);
      assert.equal(await getPublicImage(db(), slug), null);
    });

    it("is not found for a malformed address, and not shown once the account is disabled", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      const { slug } = await publishCreation(db(), ada, id, png());
      for (const bad of ["", "short", "UPPERCASE1", "../../etc", `${slug}x`, "a'b"]) assert.equal(await getPublicCreation(db(), bad), null, bad);
      await db().query("UPDATE users SET disabled_at = now() WHERE id = $1", [ada]);
      assert.equal(await getPublicCreation(db(), slug), null);
      assert.equal(await getPublicImage(db(), slug), null);
    });

    it("the database will not hold an address without an image, or an image without an address", async () => {
      const { id } = await saveCreation(db(), ada, { design: design() });
      await assert.rejects(db().query("UPDATE creations SET public_slug = 'abcdefghij' WHERE id = $1", [id]), /check/i);
      await assert.rejects(db().query("UPDATE creations SET public_image = '\\x89504e47' WHERE id = $1", [id]), /check/i);
    });

    it("the back office can list every public link and take one down whoever made it", async () => {
      const first = await saveCreation(db(), ada, { design: design("A") });
      const second = await saveCreation(db(), bob, { design: design("B") });
      const a = await publishCreation(db(), ada, first.id, png());
      await publishCreation(db(), bob, second.id, png());
      const listing = await listPublicCreations(db(), { page: 1, pageSize: 10 });
      assert.equal(listing.total, 2);
      assert.deepEqual(listing.items.map((item) => item.ownerEmail).sort(), ["ada@example.test", "bob@example.test"]);
      assert.equal(await takeDownPublicCreation(db(), first.id), true);
      assert.equal(await takeDownPublicCreation(db(), first.id), false);
      assert.equal(await takeDownPublicCreation(db(), "not-a-uuid"), false);
      assert.equal(await getPublicCreation(db(), a.slug), null);
      assert.equal((await listPublicCreations(db(), { page: 1, pageSize: 10 })).total, 1);
    });
  });

  it("deleting the person deletes everything of theirs, and nothing of anybody else's", async () => {
    const mine = await saveCreation(db(), ada, { design: design(), newCollectionName: "Mine" });
    await publishCreation(db(), ada, mine.id, png());
    const his = await saveCreation(db(), bob, { design: design("Bob's") });
    await db().query("DELETE FROM users WHERE id = $1", [ada]);
    assert.equal(Number((await db().query("SELECT count(*) FROM creations WHERE user_id = $1", [ada])).rows[0].count), 0);
    assert.equal(Number((await db().query("SELECT count(*) FROM collections WHERE user_id = $1", [ada])).rows[0].count), 0);
    assert.ok(await getCreation(db(), bob, his.id));
  });
});
