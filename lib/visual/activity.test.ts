import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { chooseGranularity, parsePeriodRequest, parseVisualEvent, statsTimeZone } from "./activity.ts";

const good = { kind: "download", format: "square", background: "clay", font: "serif", textSource: "library", locale: "fr" };

describe("parseVisualEvent", () => {
  it("reads what the creator can produce, and adds whether there was an account", () => {
    assert.deepEqual(parseVisualEvent(good, false), { ...good, signedIn: false });
    assert.deepEqual(parseVisualEvent({ ...good, kind: "save", textSource: "own", format: "story", background: "image", font: "hand", locale: "zh" }, true), {
      kind: "save",
      format: "story",
      background: "image",
      font: "hand",
      textSource: "own",
      locale: "zh",
      signedIn: true,
    });
  });

  it("refuses anything else, as the endpoint is open to everybody: one wrong field and nothing is counted", () => {
    const bad: Array<Partial<Record<keyof typeof good, unknown>>> = [
      { kind: "update" },
      { kind: "DOWNLOAD" },
      { kind: undefined },
      { format: "poster" },
      { format: "constructor" },
      { background: "gradient" },
      { font: "comic" },
      { textSource: "quote" },
      { locale: "xx" },
      { locale: "EN" },
      { kind: ["download"] },
      { format: { toString: () => "square" } },
      { locale: null },
    ];
    for (const change of bad) assert.equal(parseVisualEvent({ ...good, ...change }, false), null, JSON.stringify(change));
  });

  it("ignores what it is not asked about: no field carries anything else into the row", () => {
    const parsed = parseVisualEvent({ ...good, text: "secret words", image: "data:", email: "a@b.c" } as never, false);
    assert.deepEqual(Object.keys(parsed ?? {}).sort(), ["background", "font", "format", "kind", "locale", "signedIn", "textSource"]);
  });
});

describe("statsTimeZone", () => {
  it("uses the one asked for when it is a real time zone, else Paris", () => {
    assert.equal(statsTimeZone({ STATS_TIME_ZONE: "Africa/Abidjan" }), "Africa/Abidjan");
    assert.equal(statsTimeZone({ STATS_TIME_ZONE: " America/Montreal " }), "America/Montreal");
    for (const bad of [undefined, "", "  ", "Nowhere/Land", "paris", "'; DROP TABLE x; --"]) assert.equal(statsTimeZone({ STATS_TIME_ZONE: bad }), "Europe/Paris", String(bad));
  });
});

describe("parsePeriodRequest", () => {
  it("knows the presets, and defaults to the last 30 days", () => {
    for (const preset of ["today", "7d", "30d", "90d", "12m", "all"]) assert.deepEqual(parsePeriodRequest({ period: preset }), { preset, from: null, to: null, granularity: null });
    for (const bad of [undefined, "", "week", "7D", "constructor", "1y"]) assert.equal(parsePeriodRequest({ period: bad }).preset, "30d", String(bad));
  });

  it("takes two days as a custom period, the last one included", () => {
    assert.deepEqual(parsePeriodRequest({ from: "2026-03-01", to: "2026-03-10" }), { preset: "custom", from: "2026-03-01", to: "2026-03-10", granularity: null });
    assert.deepEqual(parsePeriodRequest({ from: "2026-03-05", to: "2026-03-05", period: "7d" }), { preset: "custom", from: "2026-03-05", to: "2026-03-05", granularity: null }, "a single day, and the days win over a preset");
  });

  it("falls back to a preset when the days are wrong, reversed, impossible or absurdly long", () => {
    const cases: Array<[Record<string, string>, string]> = [
      [{ from: "2026-03-10", to: "2026-03-01" }, "30d"],
      [{ from: "2026-02-30", to: "2026-03-10" }, "30d"],
      [{ from: "2026-13-01", to: "2026-13-02" }, "30d"],
      [{ from: "03/01/2026", to: "03/10/2026" }, "30d"],
      [{ from: "2026-03-01" }, "30d"],
      [{ to: "2026-03-01", period: "90d" }, "90d"],
      [{ from: "2000-01-01", to: "2026-03-01" }, "30d"],
      [{ from: "2026-03-01", to: "2026-03-01 OR 1=1" }, "30d"],
    ];
    for (const [params, preset] of cases) assert.equal(parsePeriodRequest(params).preset, preset, JSON.stringify(params));
  });

  it("keeps the size of columns that was asked for, and ignores one that does not exist", () => {
    for (const by of ["day", "week", "month"]) assert.equal(parsePeriodRequest({ by }).granularity, by);
    for (const bad of ["year", "Day", "", "constructor"]) assert.equal(parsePeriodRequest({ by: bad }).granularity, null, bad);
  });
});

describe("chooseGranularity", () => {
  it("follows the length of the period when nothing is asked: days, then weeks, then months", () => {
    assert.equal(chooseGranularity(1, null), "day");
    assert.equal(chooseGranularity(30, null), "day");
    assert.equal(chooseGranularity(45, null), "day");
    assert.equal(chooseGranularity(46, null), "week");
    assert.equal(chooseGranularity(90, null), "week");
    assert.equal(chooseGranularity(200, null), "week");
    assert.equal(chooseGranularity(201, null), "month");
    assert.equal(chooseGranularity(3000, null), "month");
  });

  it("keeps what was asked, unless the chart could not be read", () => {
    assert.equal(chooseGranularity(10, "week"), "week");
    assert.equal(chooseGranularity(10, "month"), "month");
    assert.equal(chooseGranularity(120, "day"), "day");
    assert.equal(chooseGranularity(121, "day"), "week", "more than 120 columns of days: weeks");
    assert.equal(chooseGranularity(3650, "day"), "month", "...and if even weeks are too many, months");
    assert.equal(chooseGranularity(1120, "week"), "week");
    assert.equal(chooseGranularity(1121, "week"), "month");
  });
});
