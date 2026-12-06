import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AbuseLogger, loggablePath, maskIp } from "./log.ts";
import { DEFAULT_GUARD_CONFIG, Guard, bucketFor, getGuard, isApiPath, type GuardConfig } from "./guard.ts";

function makeGuard(overrides: Partial<GuardConfig> = {}) {
  const lines: string[] = [];
  let clock = 1_000_000;
  const logger = new AbuseLogger("test-secret", (line) => lines.push(line), 60_000, () => clock);
  const guard = new Guard({ ...DEFAULT_GUARD_CONFIG, ...overrides }, logger, () => clock);
  return { guard, lines, advance: (ms: number) => (clock += ms) };
}

const small: GuardConfig = {
  limits: { page: { limit: 5, windowMs: 60_000 }, api: { limit: 2, windowMs: 60_000 }, admin: { limit: 4, windowMs: 60_000 }, account: { limit: 3, windowMs: 60_000 } },
  abuse: { threshold: 40, windowMs: 600_000, blockMs: 300_000 },
};

describe("Guard", () => {
  it("sends API paths to the stricter bucket", () => {
    assert.equal(bucketFor("/api/quotes"), "api");
    assert.equal(bucketFor("/api/quotes/q_abc"), "api");
    assert.equal(bucketFor("/api"), "api");
    assert.equal(bucketFor("/apiary"), "page");
    assert.equal(bucketFor("/fr"), "page");
  });

  it("gives the back office a bucket of its own, pages and endpoints alike", () => {
    for (const path of ["/admin", "/admin/login", "/admin/quotes/q_abc1234567", "/api/admin/import", "/api/admin/lookup"]) {
      assert.equal(bucketFor(path), "admin", path);
    }
    // Not the back office: a path that merely starts with the same letters, and the bare /api/admin.
    assert.equal(bucketFor("/administrator"), "page");
    assert.equal(bucketFor("/api/admin"), "api");
    assert.equal(isApiPath("/api/admin/import"), false);
    assert.equal(isApiPath("/api/quotes"), true);
    assert.equal(isApiPath("/api/admin"), true);
  });

  it("gives a visitor's account images a bucket of their own, so a gallery is not held by the API's limit", () => {
    const uuid = "0b9c2a3e-5a63-4f6e-9d4f-1a2b3c4d5e6f";
    assert.equal(bucketFor(`/api/account/thumb/${uuid}`), "account");
    assert.equal(isApiPath(`/api/account/thumb/${uuid}`), false);
    assert.equal(bucketFor("/api/accounts"), "api", "only the exact prefix");
    const { guard } = makeGuard(small);
    for (let hit = 0; hit < 3; hit++) assert.equal(guard.check("8.8.8.8", `/api/account/thumb/${uuid}`).action, "allow");
    assert.equal(guard.check("8.8.8.8", `/api/account/thumb/${uuid}`).action, "reject");
    assert.equal(guard.check("8.8.8.8", "/api/quotes").action, "allow", "the public API is counted apart");
    assert.equal(DEFAULT_GUARD_CONFIG.limits.account.limit >= 24 * 5, true, "a few pages of 24 thumbnails in a minute");
  });

  it("limits the back office on its own count, apart from pages and the API", () => {
    const { guard } = makeGuard(small);
    for (let hit = 0; hit < 4; hit++) assert.equal(guard.check("9.9.9.9", "/admin/quotes").action, "allow");
    assert.equal(guard.check("9.9.9.9", "/admin/quotes").action, "reject");
    assert.equal(guard.check("9.9.9.9", "/en").action, "allow");
    assert.equal(guard.check("9.9.9.9", "/api/quotes").action, "allow");
  });

  it("allows normal traffic and refuses the request past the limit, with a Retry-After", () => {
    const { guard } = makeGuard(small);
    assert.equal(guard.check("1.1.1.1", "/api/quotes").action, "allow");
    assert.equal(guard.check("1.1.1.1", "/api/quotes").action, "allow");
    const refused = guard.check("1.1.1.1", "/api/quotes");
    assert.equal(refused.action, "reject");
    if (refused.action === "reject") {
      assert.equal(refused.reason, "rate_limited");
      assert.equal(refused.bucket, "api");
      assert.ok(refused.retryAfterSeconds >= 1 && refused.retryAfterSeconds <= 60);
    }
  });

  it("keeps API and page counters apart", () => {
    const { guard } = makeGuard(small);
    for (let i = 0; i < 2; i++) guard.check("1.1.1.1", "/api/quotes");
    assert.equal(guard.check("1.1.1.1", "/fr").action, "allow");
  });

  it("recovers on its own when the window has passed", () => {
    const { guard, advance } = makeGuard(small);
    for (let i = 0; i < 3; i++) guard.check("1.1.1.1", "/api/quotes");
    advance(61_000);
    assert.equal(guard.check("1.1.1.1", "/api/quotes").action, "allow");
  });

  it("lets everything through when the visitor is unknown, instead of sharing one counter", () => {
    const { guard } = makeGuard(small);
    for (let i = 0; i < 50; i++) assert.equal(guard.check(null, "/api/quotes").action, "allow");
    guard.report(null, "unknown_path", "/x"); // and reporting nobody is harmless
  });

  it("holds a visitor who keeps hammering after being refused, for everything, then releases them", () => {
    const { guard, advance } = makeGuard(small);
    for (let i = 0; i < 2; i++) guard.check("1.1.1.1", "/api/quotes");
    // Each refused request weighs 8: five of them reach the threshold of 40.
    for (let i = 0; i < 5; i++) assert.equal(guard.check("1.1.1.1", "/api/quotes").action, "reject");
    const held = guard.check("1.1.1.1", "/fr");
    assert.equal(held.action, "reject");
    if (held.action === "reject") assert.equal(held.reason, "blocked");
    advance(301_000);
    assert.equal(guard.check("1.1.1.1", "/fr").action, "allow");
  });

  it("holds a scanner at the thirtieth unknown path, and lets a person who mistypes a few addresses alone", () => {
    const { guard } = makeGuard();
    for (let i = 0; i < 29; i++) guard.report("2.2.2.2", "unknown_path", `/probe-${i}`);
    assert.equal(guard.check("2.2.2.2", "/fr").action, "allow");
    guard.report("2.2.2.2", "unknown_path", "/probe-29");
    assert.equal(guard.check("2.2.2.2", "/fr").action, "reject");
    for (let i = 0; i < 3; i++) guard.report("5.5.5.5", "unknown_path", "/typo");
    assert.equal(guard.check("5.5.5.5", "/fr").action, "allow");
  });

  it("holds someone who enumerates ids after a dozen misses", () => {
    const { guard } = makeGuard();
    for (let i = 0; i < 11; i++) guard.report("3.3.3.3", "api_not_found", "/api/quotes/q_x");
    assert.equal(guard.check("3.3.3.3", "/api/quotes").action, "allow");
    guard.report("3.3.3.3", "api_not_found", "/api/quotes/q_x");
    assert.equal(guard.check("3.3.3.3", "/api/quotes").action, "reject");
  });

  it("does not hold other visitors", () => {
    const { guard } = makeGuard();
    for (let i = 0; i < 30; i++) guard.report("2.2.2.2", "unknown_path", "/p");
    assert.equal(guard.check("2.2.2.2", "/fr").action, "reject");
    assert.equal(guard.check("9.9.9.9", "/fr").action, "allow");
  });

  it("is one guard per process, shared by every bundle", () => {
    assert.equal(getGuard(), getGuard());
  });
});

describe("abuse log", () => {
  it("writes one JSON line per event, with a masked visitor and no raw address", () => {
    const { guard, lines } = makeGuard();
    guard.report("203.0.113.9", "unknown_path", "/wp-login.php?user=admin&pass=secret");
    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0]);
    assert.equal(entry.type, "abuse");
    assert.equal(entry.event, "unknown_path");
    assert.equal(entry.path, "/wp-login.php");
    assert.match(entry.client, /^[0-9a-f]{12}$/);
    assert.ok(!lines[0].includes("203.0.113.9"), "the address must not be written");
    assert.ok(!lines[0].includes("secret"), "the query string must not be written");
  });

  it("writes the start of a hold once", () => {
    const { guard, lines } = makeGuard();
    for (let i = 0; i < 40; i++) guard.report("2.2.2.2", "unknown_path", `/p${i}`);
    const events = lines.map((line) => JSON.parse(line).event);
    assert.equal(events.filter((event) => event === "hold_started").length, 1);
  });

  it("does not let an attack fill the disk: the same event from the same visitor is written once a minute", () => {
    const { guard, lines, advance } = makeGuard();
    for (let i = 0; i < 100; i++) guard.report("4.4.4.4", "api_invalid", "/api/quotes");
    assert.ok(lines.length <= 3, `${lines.length} lines`);
    advance(61_000);
    const before = lines.length;
    guard.report("4.4.4.4", "api_invalid", "/api/quotes");
    assert.equal(lines.length, before + 1);
  });

  it("masks an address the same way every time, and differently with another secret", () => {
    assert.equal(maskIp("1.2.3.4", "s"), maskIp("1.2.3.4", "s"));
    assert.notEqual(maskIp("1.2.3.4", "s"), maskIp("1.2.3.4", "t"));
    assert.notEqual(maskIp("1.2.3.4", "s"), maskIp("1.2.3.5", "s"));
  });

  it("keeps a path printable and short, and drops the query string", () => {
    assert.equal(loggablePath("/a?token=abc"), "/a");
    assert.equal(loggablePath("/a\nINJECTED\u0000b"), "/a?INJECTED?b");
    assert.equal(loggablePath("/" + "x".repeat(500)).length, 120);
  });
});
