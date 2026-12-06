import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { activityReady, activitySummary, markEventsSeen, parsePeriodRequest, recentEvents, recordVisualEvent, unseenCount, type ActivityKind } from "./activity.ts";

const skip = TEST_DATABASE_URL === undefined;

describe("visual activity against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  const db = () => schema.pool;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });
  beforeEach(async () => {
    await schema.pool.query("TRUNCATE visual_events RESTART IDENTITY");
    await schema.pool.query("DELETE FROM admin_users");
  });

  /** An event at an exact instant. */
  const add = (at: string, kind: ActivityKind, extra: Partial<{ format: string; background: string; font: string; text_source: string; locale: string; signed_in: boolean }> = {}) =>
    db().query("INSERT INTO visual_events (at, kind, format, background, font, text_source, locale, signed_in) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)", [
      at,
      kind,
      extra.format ?? "square",
      extra.background ?? "clay",
      extra.font ?? "serif",
      extra.text_source ?? "library",
      extra.locale ?? "en",
      extra.signed_in ?? false,
    ]);
  const range = (from: string, to: string, by?: string) => parsePeriodRequest({ from, to, ...(by ? { by } : {}) });

  describe("what is kept", () => {
    it("records an event, and nothing in it says who", async () => {
      await recordVisualEvent(db(), { kind: "download", format: "story", background: "image", font: "hand", textSource: "own", locale: "ar", signedIn: true });
      const columns = (await db().query("SELECT column_name FROM information_schema.columns WHERE table_name = 'visual_events' AND table_schema = current_schema() ORDER BY column_name")).rows.map((row) => row.column_name);
      assert.deepEqual(columns, ["at", "background", "font", "format", "id", "kind", "locale", "signed_in", "text_source"]);
      const row = (await db().query("SELECT kind, format, background, font, text_source, locale, signed_in FROM visual_events")).rows[0];
      assert.deepEqual(row, { kind: "download", format: "story", background: "image", font: "hand", text_source: "own", locale: "ar", signed_in: true });
    });

    it("refuses what the database will not hold, whatever the code does", async () => {
      await assert.rejects(add("2026-03-01T10:00:00Z", "update" as ActivityKind), /check/i);
      await assert.rejects(add("2026-03-01T10:00:00Z", "save", { locale: "xx" }), /check/i);
      await assert.rejects(add("2026-03-01T10:00:00Z", "save", { format: "Square" }), /check/i);
      await assert.rejects(add("2026-03-01T10:00:00Z", "save", { text_source: "quote" }), /check/i);
      await assert.rejects(add("2026-03-01T10:00:00Z", "save", { font: "x; DROP TABLE visual_events" }), /check/i);
    });

    it("knows whether its table exists, so the page can say to run the migration", async () => {
      assert.equal(await activityReady(db()), true);
      const fresh = await createTestSchema(TEST_DATABASE_URL as string, { migrate: false });
      try {
        assert.equal(await activityReady(fresh.pool), false);
      } finally {
        await fresh.drop();
      }
    });
  });

  describe("the figures of a period", () => {
    it("fills every day of the period, zeros included, and counts each kind apart", async () => {
      await add("2026-03-02T12:00:00Z", "save");
      await add("2026-03-02T13:00:00Z", "download");
      await add("2026-03-02T14:00:00Z", "download");
      await add("2026-03-04T09:00:00Z", "save");
      await add("2026-03-09T09:00:00Z", "save"); // after the period
      await add("2026-02-27T09:00:00Z", "save"); // before it
      const summary = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC" });
      assert.equal(summary.granularity, "day");
      assert.deepEqual(summary.buckets.map((bucket) => [bucket.start.toISOString().slice(0, 10), bucket.save, bucket.download]), [
        ["2026-03-01", 0, 0],
        ["2026-03-02", 1, 2],
        ["2026-03-03", 0, 0],
        ["2026-03-04", 1, 0],
        ["2026-03-05", 0, 0],
        ["2026-03-06", 0, 0],
        ["2026-03-07", 0, 0],
      ]);
      assert.deepEqual(summary.totals, { save: 2, download: 2 });
    });

    it("cuts days at midnight in the time zone it is given, not in UTC", async () => {
      await add("2026-03-05T23:30:00Z", "download"); // 00:30 on the 6th in Paris, still the 5th in UTC
      const utc = await activitySummary(db(), range("2026-03-05", "2026-03-06"), { zone: "UTC" });
      assert.deepEqual(utc.buckets.map((bucket) => bucket.download), [1, 0]);
      const paris = await activitySummary(db(), range("2026-03-05", "2026-03-06"), { zone: "Europe/Paris" });
      assert.deepEqual(paris.buckets.map((bucket) => bucket.download), [0, 1]);
      assert.equal(paris.buckets[0].start.toISOString(), "2026-03-04T23:00:00.000Z", "a Paris day starts at 23:00 UTC in March");
      assert.equal(paris.to.toISOString(), "2026-03-06T23:00:00.000Z");
    });

    it("keeps one column per calendar day across the change to summer time", async () => {
      await add("2026-03-28T22:30:00Z", "save"); // 23:30 on the 28th in Paris
      await add("2026-03-29T00:30:00Z", "save"); // 01:30 on the 29th, before the clocks move
      await add("2026-03-29T01:30:00Z", "save"); // 03:30 on the 29th, after
      await add("2026-03-29T22:00:00Z", "save"); // 00:00 on the 30th
      const summary = await activitySummary(db(), range("2026-03-28", "2026-03-30"), { zone: "Europe/Paris" });
      assert.deepEqual(summary.buckets.map((bucket) => bucket.save), [1, 2, 1]);
      assert.equal(summary.totals.save, 4, "every event once");
    });

    it("compares with the period of the same length just before", async () => {
      await add("2026-03-02T12:00:00Z", "download");
      await add("2026-03-03T12:00:00Z", "save");
      await add("2026-02-23T12:00:00Z", "download");
      await add("2026-02-24T12:00:00Z", "download");
      await add("2026-02-24T13:00:00Z", "download");
      await add("2026-02-20T12:00:00Z", "download"); // before that again
      const summary = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC" });
      assert.deepEqual(summary.totals, { save: 1, download: 1 });
      assert.deepEqual(summary.previous, { save: 0, download: 3 }, "22 to 28 February");
    });

    it("has nothing to compare with for 'all', which starts at the first event", async () => {
      await add("2026-01-10T12:00:00Z", "save");
      await add("2026-02-10T12:00:00Z", "download");
      const summary = await activitySummary(db(), parsePeriodRequest({ period: "all" }), { zone: "UTC" });
      assert.equal(summary.previous, null);
      assert.equal(summary.totals.save + summary.totals.download, 2);
      assert.equal(summary.buckets[0].start.toISOString().slice(0, 10), "2026-01-01", "the first column is the month of the first event");
    });

    it("counts in weeks starting on Monday, and months starting on the 1st", async () => {
      await add("2026-02-02T08:00:00Z", "save"); // a Monday
      await add("2026-02-08T22:00:00Z", "save"); // the Sunday after: same week
      await add("2026-02-09T00:00:00Z", "save"); // the next Monday
      const weeks = await activitySummary(db(), range("2026-02-02", "2026-02-22", "week"), { zone: "UTC" });
      assert.equal(weeks.granularity, "week");
      assert.deepEqual(weeks.buckets.map((bucket) => [bucket.start.toISOString().slice(0, 10), bucket.save]), [
        ["2026-02-02", 2],
        ["2026-02-09", 1],
        ["2026-02-16", 0],
      ]);
      await add("2026-04-20T08:00:00Z", "download");
      const months = await activitySummary(db(), range("2026-01-15", "2026-04-30", "month"), { zone: "UTC" });
      assert.deepEqual(months.buckets.map((bucket) => bucket.start.toISOString().slice(0, 7)), ["2026-01", "2026-02", "2026-03", "2026-04"]);
      assert.deepEqual(months.buckets.map((bucket) => bucket.save + bucket.download), [0, 3, 0, 1]);
    });

    it("answers a period with nothing in it with zeros, not with nothing", async () => {
      const summary = await activitySummary(db(), range("2026-03-01", "2026-03-03"), { zone: "UTC" });
      assert.equal(summary.buckets.length, 3);
      assert.deepEqual(summary.totals, { save: 0, download: 0 });
      assert.deepEqual(summary.previous, { save: 0, download: 0 });
      for (const rows of Object.values(summary.breakdown)) assert.deepEqual(rows, []);
    });

    it("works for the presets, measured from now", async () => {
      await db().query("INSERT INTO visual_events (kind, format, background, font, text_source, locale) VALUES ('download', 'square', 'clay', 'serif', 'library', 'en')");
      await db().query("INSERT INTO visual_events (at, kind, format, background, font, text_source, locale) VALUES (now() - interval '10 days', 'save', 'square', 'clay', 'serif', 'library', 'en')");
      await db().query("INSERT INTO visual_events (at, kind, format, background, font, text_source, locale) VALUES (now() - interval '45 days', 'save', 'square', 'clay', 'serif', 'library', 'en')");
      const total = async (period: string) => {
        const summary = await activitySummary(db(), parsePeriodRequest({ period }));
        return summary.totals.save + summary.totals.download;
      };
      assert.equal(await total("today"), 1);
      assert.equal(await total("7d"), 1);
      assert.equal(await total("30d"), 2);
      assert.equal(await total("90d"), 3);
      assert.equal(await total("12m"), 3);
      assert.equal(await total("all"), 3);
      assert.equal((await activitySummary(db(), parsePeriodRequest({ period: "30d" }))).buckets.length, 30);
      assert.equal((await activitySummary(db(), parsePeriodRequest({ period: "today" }))).buckets.length, 1);
      assert.equal((await activitySummary(db(), parsePeriodRequest({ period: "12m" }))).granularity, "month");
    });

    it("says how the visuals are made, for the kinds asked for, the most common first", async () => {
      await add("2026-03-02T10:00:00Z", "download", { format: "square", background: "clay", font: "serif", text_source: "library", locale: "fr", signed_in: false });
      await add("2026-03-02T11:00:00Z", "download", { format: "square", background: "ink", font: "hand", text_source: "own", locale: "fr", signed_in: true });
      await add("2026-03-02T12:00:00Z", "download", { format: "story", background: "clay", font: "serif", text_source: "library", locale: "en", signed_in: false });
      await add("2026-03-02T13:00:00Z", "save", { format: "portrait", background: "image", font: "elegant", text_source: "own", locale: "de", signed_in: true });
      const downloads = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC", kinds: ["download"] });
      assert.deepEqual(downloads.breakdown.format, [{ value: "square", count: 2 }, { value: "story", count: 1 }]);
      assert.deepEqual(downloads.breakdown.background, [{ value: "clay", count: 2 }, { value: "ink", count: 1 }]);
      assert.deepEqual(downloads.breakdown.font, [{ value: "serif", count: 2 }, { value: "hand", count: 1 }]);
      assert.deepEqual(downloads.breakdown.textSource, [{ value: "library", count: 2 }, { value: "own", count: 1 }]);
      assert.deepEqual(downloads.breakdown.audience, [{ value: "anonymous", count: 2 }, { value: "account", count: 1 }]);
      assert.deepEqual(downloads.breakdown.locale, [{ value: "fr", count: 2 }, { value: "en", count: 1 }]);
      const saves = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC", kinds: ["save"] });
      assert.deepEqual(saves.breakdown.format, [{ value: "portrait", count: 1 }]);
      const both = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC" });
      assert.equal(both.breakdown.format.reduce((sum, row) => sum + row.count, 0), 4);
      assert.deepEqual(both.totals, { save: 1, download: 3 }, "the totals count both kinds whatever the breakdown is asked for");
    });

    it("breaks ties by name, so two reloads show the same order", async () => {
      await add("2026-03-02T10:00:00Z", "download", { font: "serif" });
      await add("2026-03-02T11:00:00Z", "download", { font: "hand" });
      await add("2026-03-02T12:00:00Z", "download", { font: "display" });
      const summary = await activitySummary(db(), range("2026-03-01", "2026-03-07"), { zone: "UTC" });
      assert.deepEqual(summary.breakdown.font.map((row) => row.value), ["display", "hand", "serif"]);
    });
  });

  describe("the notifications", () => {
    const admin = async (email: string) => db().query("INSERT INTO admin_users (email, password_hash) VALUES ($1, 'x')", [email]);

    it("counts what an administrator has not seen, for each administrator apart", async () => {
      await admin("one@example.test");
      await admin("two@example.test");
      assert.equal(await unseenCount(db(), "one@example.test"), 0);
      await add("2026-03-02T10:00:00Z", "save");
      await add("2026-03-02T11:00:00Z", "download");
      assert.equal(await unseenCount(db(), "one@example.test"), 2);
      assert.equal(await unseenCount(db(), "two@example.test"), 2);
      await markEventsSeen(db(), "one@example.test");
      assert.equal(await unseenCount(db(), "one@example.test"), 0);
      assert.equal(await unseenCount(db(), "two@example.test"), 2, "the other one has not looked");
      await add("2026-03-02T12:00:00Z", "download");
      assert.equal(await unseenCount(db(), "one@example.test"), 1);
      assert.equal(await unseenCount(db(), "One@Example.test"), 1, "an address in capitals is the same administrator");
    });

    it("lists the latest first, saying which are new, and 'seen' keeps them as they were", async () => {
      await admin("one@example.test");
      await add("2026-03-02T10:00:00Z", "save", { format: "story" });
      await add("2026-03-02T11:00:00Z", "download", { locale: "fr", signed_in: true });
      const before = await recentEvents(db(), "one@example.test", 10);
      assert.deepEqual(before.map((event) => [event.kind, event.isNew]), [["download", true], ["save", true]]);
      assert.deepEqual({ format: before[1].format, locale: before[0].locale, signedIn: before[0].signedIn }, { format: "story", locale: "fr", signedIn: true });
      await markEventsSeen(db(), "one@example.test");
      await add("2026-03-02T12:00:00Z", "download");
      const after = await recentEvents(db(), "one@example.test", 10);
      assert.deepEqual(after.map((event) => event.isNew), [true, false, false]);
      assert.equal((await recentEvents(db(), "one@example.test", 2)).length, 2, "up to the limit");
    });

    it("knows nobody it was not told of: an unknown address has seen nothing", async () => {
      await add("2026-03-02T10:00:00Z", "save");
      assert.equal(await unseenCount(db(), "nobody@example.test"), 1);
      await markEventsSeen(db(), "nobody@example.test"); // nothing to update, and no failure
      assert.equal(await unseenCount(db(), "nobody@example.test"), 1);
    });
  });
});
