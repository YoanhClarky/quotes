import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hashPassword, passwordProblem, verifyPassword } from "./password.ts";

// 2^14 keeps the tests quick; production uses 2^16 (the default).
const FAST = { log2N: 14, r: 8, p: 1 };

describe("password hashing", () => {
  it("accepts the right password and refuses a wrong one", async () => {
    const hash = await hashPassword("correct horse battery staple", FAST);
    assert.equal(await verifyPassword("correct horse battery staple", hash), true);
    assert.equal(await verifyPassword("correct horse battery stapl", hash), false);
    assert.equal(await verifyPassword("", hash), false);
  });

  it("never stores the password and salts every hash", async () => {
    const a = await hashPassword("same password, twice", FAST);
    const b = await hashPassword("same password, twice", FAST);
    assert.notEqual(a, b);
    assert.ok(!a.includes("same password"));
    assert.match(a, /^scrypt\$14\$8\$1\$[\w-]+\$[\w-]+$/);
  });

  it("treats two spellings of the same text as one password (Unicode normalisation)", async () => {
    const hash = await hashPassword("café au lait chaud!", FAST);
    assert.equal(await verifyPassword("café au lait chaud!", hash), true);
  });

  it("answers false, not an error, for a missing or malformed hash", async () => {
    assert.equal(await verifyPassword("whatever password", null), false);
    assert.equal(await verifyPassword("whatever password", undefined), false);
    assert.equal(await verifyPassword("whatever password", ""), false);
    assert.equal(await verifyPassword("whatever password", "scrypt$99$8$1$AAAA$BBBB"), false);
    assert.equal(await verifyPassword("whatever password", "plain-text-password"), false);
  });

  it("refuses a stored hash that asks for absurd cost", async () => {
    const hash = await hashPassword("a long enough password", FAST);
    const parts = hash.split("$");
    parts[1] = "30";
    assert.equal(await verifyPassword("a long enough password", parts.join("$")), false);
  });
});

describe("passwordProblem", () => {
  const email = "boss@example.com";

  it("asks for at least 12 characters", () => {
    assert.match(passwordProblem("short", email) ?? "", /12/);
    assert.equal(passwordProblem("twelve chars", email), null);
  });

  it("counts characters, not UTF-16 units", () => {
    // Eleven emoji are 22 UTF-16 units but 11 characters: still too short.
    assert.match(passwordProblem("\u{1F600}".repeat(11), email) ?? "", /12/);
    assert.equal(passwordProblem("\u{1F600}".repeat(12), email), "Ce mot de passe est trop répétitif.");
    assert.match(passwordProblem("\u{1F600}\u{1F601}\u{1F602}\u{1F603}\u{1F604}\u{1F605}", email) ?? "", /12/);
  });

  it("refuses a repetitive password, one holding the e-mail, and an enormous one", () => {
    assert.match(passwordProblem("aaaaaaaaaaaaaaaa", email) ?? "", /répétitif/);
    assert.match(passwordProblem("my-boss-password-1", email) ?? "", /e-mail/);
    assert.match(passwordProblem("x1".repeat(200), email) ?? "", /256/);
  });
});
