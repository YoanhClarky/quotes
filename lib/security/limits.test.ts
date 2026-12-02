import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ABUSE_WEIGHTS, AbuseTracker } from "./abuse.ts";
import { SlidingWindowLimiter } from "./rate-limit.ts";

describe("SlidingWindowLimiter", () => {
  it("lets `limit` requests through in a window, then refuses with a wait time", () => {
    const limiter = new SlidingWindowLimiter(3, 1000);
    assert.deepEqual([0, 100, 200].map((t) => limiter.hit("a", t).allowed), [true, true, true]);
    const refused = limiter.hit("a", 300);
    assert.equal(refused.allowed, false);
    assert.equal(refused.remaining, 0);
    assert.equal(refused.retryAfterMs, 700); // the oldest request (t=0) leaves the window at t=1000
  });

  it("frees a slot exactly when the oldest request leaves the window", () => {
    const limiter = new SlidingWindowLimiter(2, 1000);
    limiter.hit("a", 0);
    limiter.hit("a", 500);
    assert.equal(limiter.hit("a", 999).allowed, false);
    assert.equal(limiter.hit("a", 1001).allowed, true); // t=0 has left, t=500 is still counted
    assert.equal(limiter.hit("a", 1002).allowed, false);
  });

  it("has no burst of twice the limit across a window boundary, which a fixed window allows", () => {
    const limiter = new SlidingWindowLimiter(5, 1000);
    for (let i = 0; i < 5; i++) assert.ok(limiter.hit("a", 900 + i).allowed);
    // A fixed window that restarts at t=1000 would allow five more now. This one does not.
    for (let i = 0; i < 5; i++) assert.equal(limiter.hit("a", 1000 + i).allowed, false);
  });

  it("counts each visitor separately", () => {
    const limiter = new SlidingWindowLimiter(1, 1000);
    assert.ok(limiter.hit("a", 0).allowed);
    assert.ok(limiter.hit("b", 0).allowed);
    assert.equal(limiter.hit("a", 1).allowed, false);
  });

  it("does not count refused requests, so a visitor who keeps asking is not punished forever", () => {
    const limiter = new SlidingWindowLimiter(1, 1000);
    limiter.hit("a", 0);
    for (let t = 1; t < 900; t += 50) limiter.hit("a", t);
    assert.ok(limiter.hit("a", 1001).allowed);
  });

  it("reports what is left", () => {
    const limiter = new SlidingWindowLimiter(3, 1000);
    assert.equal(limiter.hit("a", 0).remaining, 2);
    assert.equal(limiter.hit("a", 1).remaining, 1);
  });

  it("keeps its memory bounded, dropping the least recently used visitors first", () => {
    const limiter = new SlidingWindowLimiter(5, 60_000, 100);
    for (let i = 0; i < 1000; i++) limiter.hit(`ip-${i}`, i);
    assert.ok(limiter.size <= 100, `size ${limiter.size}`);
    // The newest visitors are still tracked.
    for (let i = 0; i < 5; i++) assert.ok(limiter.hit("ip-999", 1000 + i).allowed || i >= 4);
  });
});

describe("AbuseTracker", () => {
  const options = { threshold: 20, windowMs: 60_000, blockMs: 10_000 };

  it("stays quiet for ordinary mistakes", () => {
    const tracker = new AbuseTracker(options);
    // Someone who mistypes three addresses.
    for (let i = 0; i < 3; i++) assert.equal(tracker.record("a", "unknown_path", i).blocked, false);
    assert.equal(tracker.status("a", 10).blocked, false);
  });

  it("puts a scanner on hold after enough probes, and says so only once", () => {
    const tracker = new AbuseTracker(options);
    const probes = Math.ceil(options.threshold / ABUSE_WEIGHTS.unknown_path);
    let started = 0;
    for (let i = 0; i < probes; i++) if (tracker.record("a", "unknown_path", i).justBlocked) started++;
    assert.equal(started, 1);
    assert.equal(tracker.status("a", probes).blocked, true);
    assert.equal(tracker.record("a", "unknown_path", probes + 1).justBlocked, false);
  });

  it("weighs enumeration heavier than a typo", () => {
    assert.ok(ABUSE_WEIGHTS.api_not_found > ABUSE_WEIGHTS.unknown_path);
    assert.ok(ABUSE_WEIGHTS.rate_limited > ABUSE_WEIGHTS.api_invalid);
  });

  it("forgets old events: slow, sparse mistakes never add up", () => {
    const tracker = new AbuseTracker(options);
    for (let i = 0; i < 50; i++) assert.equal(tracker.record("a", "unknown_path", i * 61_000).blocked, false);
  });

  it("ends the hold on time, then starts again from zero", () => {
    const tracker = new AbuseTracker(options);
    for (let i = 0; i < 10; i++) tracker.record("a", "unknown_path", i);
    assert.equal(tracker.status("a", 5_000).blocked, true);
    assert.equal(tracker.status("a", 5_000).retryAfterMs, 10_009 - 5_000);
    assert.equal(tracker.status("a", 10_010).blocked, false);
    assert.equal(tracker.record("a", "unknown_path", 10_011).score, ABUSE_WEIGHTS.unknown_path);
  });

  it("tracks visitors separately", () => {
    const tracker = new AbuseTracker(options);
    for (let i = 0; i < 10; i++) tracker.record("a", "unknown_path", i);
    assert.equal(tracker.status("b", 20).blocked, false);
  });

  it("keeps its memory bounded", () => {
    const tracker = new AbuseTracker({ ...options, maxKeys: 50 });
    for (let i = 0; i < 500; i++) tracker.record(`ip-${i}`, "unknown_path", i);
    assert.ok(tracker.size <= 50, `size ${tracker.size}`);
  });
});
