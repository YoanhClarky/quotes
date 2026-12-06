import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { deleteMyReview, deleteReview, getMyReview, listPublishedReviews, listReviews, reviewStats, saveReview, setReviewStatus } from "./reviews.ts";

const skip = TEST_DATABASE_URL === undefined;

describe("reviews against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  let ada: string;
  let bob: string;
  let cleo: string;
  const db = () => schema.pool;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });
  beforeEach(async () => {
    await schema.pool.query("TRUNCATE users CASCADE");
    const insert = async (email: string, name: string) =>
      (await schema.pool.query("INSERT INTO users (email, display_name, password_hash, email_verified_at) VALUES ($1, $2, 'x', now()) RETURNING id", [email, name])).rows[0].id as string;
    ada = await insert("ada@example.test", "Ada");
    bob = await insert("bob@example.test", "Bob");
    cleo = await insert("cleo@example.test", "Cleo");
  });

  const send = (userId: string, name: string, rating: number, comment: string | null, locale: "en" | "fr" = "en") => saveReview(db(), userId, { rating, comment, authorName: name, locale });
  const statusOf = async (userId: string) => (await db().query("SELECT status, published_at FROM reviews WHERE user_id = $1", [userId])).rows[0] as { status: string; published_at: Date | null };
  const idOf = async (userId: string) => (await db().query("SELECT id FROM reviews WHERE user_id = $1", [userId])).rows[0].id as string;

  describe("a person's own review", () => {
    it("is made once, then replaced: one review per person", async () => {
      assert.equal(await getMyReview(db(), ada), null);
      assert.deepEqual(await send(ada, "Ada", 4, "Nice."), { created: true });
      assert.deepEqual(await send(ada, "Ada", 5, "Very nice."), { created: false });
      const mine = await getMyReview(db(), ada);
      assert.equal(mine?.rating, 5);
      assert.equal(mine?.comment, "Very nice.");
      assert.equal(mine?.published, false);
      assert.equal(Number((await db().query("SELECT count(*) FROM reviews")).rows[0].count), 1);
    });

    it("can be stars alone", async () => {
      await send(ada, "Ada", 3, null);
      assert.equal((await getMyReview(db(), ada))?.comment, null);
    });

    it("is only ever one's own: somebody else's is not visible, and not deletable", async () => {
      await send(ada, "Ada", 5, "Mine.");
      assert.equal(await getMyReview(db(), bob), null);
      assert.equal(await deleteMyReview(db(), bob), false);
      assert.ok(await getMyReview(db(), ada));
      assert.equal(await deleteMyReview(db(), ada), true);
      assert.equal(await getMyReview(db(), ada), null);
      assert.equal(await deleteMyReview(db(), ada), false, "nothing left to delete");
    });

    it("refuses what the database will not hold, whatever the code does", async () => {
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, author_name) VALUES ($1, 0, 'A')", [ada]), /reviews_rating_check|check/i);
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, author_name) VALUES ($1, 6, 'A')", [ada]), /check/i);
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, comment, author_name) VALUES ($1, 3, '   ', 'A')", [ada]), /check/i);
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, author_name) VALUES ($1, 3, '')", [ada]), /check/i);
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, author_name, status) VALUES ($1, 3, 'A', 'published')", [ada]), /check/i, "published needs words and a date");
      await assert.rejects(db().query("INSERT INTO reviews (user_id, rating, author_name, locale) VALUES ($1, 3, 'A', 'xx')", [ada]), /check/i);
    });

    it("goes with the account when the account is deleted", async () => {
      await send(ada, "Ada", 5, "Gone with me.");
      await db().query("DELETE FROM users WHERE id = $1", [ada]);
      assert.equal(Number((await db().query("SELECT count(*) FROM reviews")).rows[0].count), 0);
    });
  });

  describe("what is shown, and when", () => {
    it("shows nothing until an administrator publishes, and then only that review", async () => {
      await send(ada, "Ada", 5, "Great.");
      await send(bob, "Bob", 2, "Meh.");
      assert.deepEqual(await listPublishedReviews(db(), { limit: 10, preferLocale: "en" }), []);
      assert.equal(await setReviewStatus(db(), await idOf(ada), "published"), "ok");
      const shown = await listPublishedReviews(db(), { limit: 10, preferLocale: "en" });
      assert.equal(shown.length, 1);
      assert.deepEqual({ rating: shown[0].rating, comment: shown[0].comment, authorName: shown[0].authorName, locale: shown[0].locale }, { rating: 5, comment: "Great.", authorName: "Ada", locale: "en" });
      assert.deepEqual(Object.keys(shown[0]).sort(), ["authorName", "comment", "id", "locale", "rating"], "no user id, no e-mail, no date");
      assert.equal((await getMyReview(db(), ada))?.published, true);
      assert.equal((await getMyReview(db(), bob))?.published, false);
    });

    it("cannot publish stars alone: there is nothing to show", async () => {
      await send(ada, "Ada", 5, null);
      assert.equal(await setReviewStatus(db(), await idOf(ada), "published"), "no_comment");
      assert.equal((await statusOf(ada)).status, "pending");
      assert.deepEqual(await listPublishedReviews(db(), { limit: 10, preferLocale: "en" }), []);
    });

    it("puts a published review back to waiting when its words, its stars or its name change, and leaves it when they do not", async () => {
      await send(ada, "Ada", 5, "Great.");
      await setReviewStatus(db(), await idOf(ada), "published");
      const published = await statusOf(ada);
      assert.equal(published.status, "published");
      assert.ok(published.published_at);

      await send(ada, "Ada", 5, "Great."); // the same again
      assert.equal((await statusOf(ada)).status, "published", "unchanged: still published");

      await send(ada, "Ada", 5, "Great, and a link: example.test");
      assert.deepEqual(await statusOf(ada), { status: "pending", published_at: null }, "other words: read again");
      assert.deepEqual(await listPublishedReviews(db(), { limit: 10, preferLocale: "en" }), []);

      await setReviewStatus(db(), await idOf(ada), "published");
      await send(ada, "Ada", 1, "Great, and a link: example.test");
      assert.equal((await statusOf(ada)).status, "pending", "other stars: read again");

      await setReviewStatus(db(), await idOf(ada), "published");
      await send(ada, "Ada Lovelace", 1, "Great, and a link: example.test");
      assert.equal((await statusOf(ada)).status, "pending", "another name: read again");
    });

    it("keeps a hidden review hidden when it is sent again unchanged, and reopens it when it is changed", async () => {
      await send(ada, "Ada", 1, "Bad.");
      await setReviewStatus(db(), await idOf(ada), "hidden");
      await send(ada, "Ada", 1, "Bad.");
      assert.equal((await statusOf(ada)).status, "hidden");
      await send(ada, "Ada", 2, "Better.");
      assert.equal((await statusOf(ada)).status, "pending");
    });

    it("shows the reviews in the visitor's language first, then the newest, up to the limit", async () => {
      await send(ada, "Ada", 5, "First, English.", "en");
      await send(bob, "Bob", 4, "Deuxième, français.", "fr");
      await send(cleo, "Cleo", 3, "Third, English.", "en");
      for (const user of [ada, bob, cleo]) {
        await setReviewStatus(db(), await idOf(user), "published");
        await db().query("UPDATE reviews SET published_at = now() + (random() * interval '1 second') WHERE user_id = $1", [user]);
      }
      await db().query("UPDATE reviews SET published_at = '2030-01-01' WHERE user_id = $1", [ada]);
      await db().query("UPDATE reviews SET published_at = '2030-01-03' WHERE user_id = $1", [bob]);
      await db().query("UPDATE reviews SET published_at = '2030-01-02' WHERE user_id = $1", [cleo]);
      assert.deepEqual((await listPublishedReviews(db(), { limit: 10, preferLocale: "fr" })).map((review) => review.authorName), ["Bob", "Cleo", "Ada"]);
      assert.deepEqual((await listPublishedReviews(db(), { limit: 10, preferLocale: "en" })).map((review) => review.authorName), ["Cleo", "Ada", "Bob"]);
      assert.equal((await listPublishedReviews(db(), { limit: 2, preferLocale: "en" })).length, 2);
    });

    it("answers with no reviews, not an error, before the reviews table exists", async () => {
      const fresh = await createTestSchema(TEST_DATABASE_URL as string, { migrate: false });
      try {
        assert.deepEqual(await listPublishedReviews(fresh.pool, { limit: 5, preferLocale: "en" }), []);
        assert.equal(await reviewStats(fresh.pool), null);
      } finally {
        await fresh.drop();
      }
    });
  });

  describe("the back office", () => {
    it("lists every review with its author's address, by status, newest change first, with a total", async () => {
      await send(ada, "Ada", 5, "One.");
      await send(bob, "Bob", 1, "Two.");
      await send(cleo, "Cleo", 3, null);
      await setReviewStatus(db(), await idOf(ada), "published");
      await setReviewStatus(db(), await idOf(bob), "hidden");
      const all = await listReviews(db(), { status: "all", page: 1, pageSize: 10 });
      assert.equal(all.total, 3);
      assert.deepEqual(new Set(all.items.map((item) => item.email)), new Set(["ada@example.test", "bob@example.test", "cleo@example.test"]));
      assert.deepEqual((await listReviews(db(), { status: "pending", page: 1, pageSize: 10 })).items.map((item) => item.authorName), ["Cleo"]);
      assert.deepEqual((await listReviews(db(), { status: "published", page: 1, pageSize: 10 })).items.map((item) => item.authorName), ["Ada"]);
      assert.deepEqual((await listReviews(db(), { status: "hidden", page: 1, pageSize: 10 })).items.map((item) => item.authorName), ["Bob"]);
      const paged = await listReviews(db(), { status: "all", page: 2, pageSize: 2 });
      assert.equal(paged.items.length, 1);
      assert.equal(paged.total, 3);
    });

    it("counts them and averages the stars of all of them, published or not", async () => {
      assert.deepEqual(await reviewStats(db()), { total: 0, pending: 0, published: 0, hidden: 0, average: null, distribution: [0, 0, 0, 0, 0] });
      await send(ada, "Ada", 5, "One.");
      await send(bob, "Bob", 1, "Two.");
      await send(cleo, "Cleo", 4, null);
      await setReviewStatus(db(), await idOf(ada), "published");
      await setReviewStatus(db(), await idOf(bob), "hidden");
      assert.deepEqual(await reviewStats(db()), { total: 3, pending: 1, published: 1, hidden: 1, average: 3.33, distribution: [1, 0, 0, 1, 1] });
    });

    it("publishes, hides and reopens, keeping the date of the first publication, and says when a review is gone", async () => {
      await send(ada, "Ada", 5, "One.");
      const id = await idOf(ada);
      assert.equal(await setReviewStatus(db(), id, "published"), "ok");
      const first = (await statusOf(ada)).published_at as Date;
      assert.equal(await setReviewStatus(db(), id, "published"), "ok");
      assert.deepEqual((await statusOf(ada)).published_at, first, "publishing again keeps the date");
      assert.equal(await setReviewStatus(db(), id, "hidden"), "ok");
      assert.deepEqual(await statusOf(ada), { status: "hidden", published_at: null });
      assert.equal(await setReviewStatus(db(), id, "pending"), "ok");
      assert.equal((await statusOf(ada)).status, "pending");
      assert.equal(await setReviewStatus(db(), "11111111-2222-3333-4444-555555555555", "published"), "gone");
      assert.equal(await setReviewStatus(db(), "not-an-id", "published"), "gone");
      assert.equal(await setReviewStatus(db(), "1; DROP TABLE reviews", "hidden"), "gone");
    });

    it("deletes a review whoever wrote it", async () => {
      await send(ada, "Ada", 5, "One.");
      const id = await idOf(ada);
      assert.equal(await deleteReview(db(), "not-an-id"), false);
      assert.equal(await deleteReview(db(), id), true);
      assert.equal(await deleteReview(db(), id), false);
      assert.equal(await getMyReview(db(), ada), null);
    });
  });
});
