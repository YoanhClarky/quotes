import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { after, before, describe, it } from "node:test";

import { migrationUrl } from "../db/migrations.ts";
import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { attemptLogin } from "./login.ts";
import { hashPassword } from "./password.ts";
import {
  adminSchemaReady,
  closeAllSessions,
  closeSession,
  createAdminAccount,
  findAccountByEmail,
  hashToken,
  MAX_FAILED_LOGINS,
  openSession,
  resolveSession,
  setDisabled,
  setPassword,
  setTotpSecret,
} from "./store.ts";
import { generateTotpSecret, stepAt, totpCode } from "./totp.ts";

const FAST = { log2N: 14, r: 8, p: 1 };
const PASSWORD = "a perfectly fine passphrase";
const skip = TEST_DATABASE_URL === undefined;

describe("admin sign-in against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  let counter = 0;

  const savedKey = process.env.DATA_ENCRYPTION_KEY;

  before(async () => {
    // Second factors are sealed before they are stored, which needs a key (any, for these tests).
    process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    if (savedKey === undefined) delete process.env.DATA_ENCRYPTION_KEY;
    else process.env.DATA_ENCRYPTION_KEY = savedKey;
    await schema.drop();
  });

  async function account(options: { totp?: boolean } = {}) {
    const email = `admin${++counter}@example.com`;
    const secret = options.totp ? generateTotpSecret() : null;
    const admin = await createAdminAccount(schema.pool, { email, passwordHash: await hashPassword(PASSWORD, FAST), totpSecret: secret });
    return { ...admin, secret };
  }

  it("knows whether migration 005 has been run, so /admin can say what to do instead of failing", async () => {
    const bare = await createTestSchema(TEST_DATABASE_URL as string);
    try {
      await bare.pool.query("DROP TABLE admin_audit_log, admin_sessions, admin_users");
      assert.equal(await adminSchemaReady(bare.pool), false);
      await bare.pool.query(await readFile(fileURLToPath(migrationUrl("005_admin.sql")), "utf8"));
      assert.equal(await adminSchemaReady(bare.pool), true);
    } finally {
      await bare.drop();
    }
  });

  it("signs in with the right password and opens a session that resolves back to the account", async () => {
    const admin = await account();
    const outcome = await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" });
    assert.ok(outcome.ok);
    assert.deepEqual(await resolveSession(schema.pool, outcome.token), { id: admin.id, email: admin.email });
    assert.ok(outcome.expiresAt.getTime() > Date.now() + 11 * 3600 * 1000);
  });

  it("stores only a hash of the session token", async () => {
    const admin = await account();
    const { token } = await openSession(schema.pool, admin.id);
    const rows = await schema.pool.query("SELECT token_hash FROM admin_sessions WHERE admin_id = $1", [admin.id]);
    assert.equal(rows.rows[0].token_hash, hashToken(token));
    assert.notEqual(rows.rows[0].token_hash, token);
  });

  it("accepts the e-mail in any case, with stray spaces", async () => {
    const admin = await account();
    const outcome = await attemptLogin(schema.pool, { email: `  ${admin.email.toUpperCase()} `, password: PASSWORD, code: "" });
    assert.ok(outcome.ok);
  });

  it("refuses a wrong password, an unknown account and a malformed e-mail the same way", async () => {
    const admin = await account();
    const wrong = await attemptLogin(schema.pool, { email: admin.email, password: "not the password", code: "" });
    const unknown = await attemptLogin(schema.pool, { email: "nobody@example.com", password: PASSWORD, code: "" });
    const malformed = await attemptLogin(schema.pool, { email: "not-an-email", password: PASSWORD, code: "" });
    assert.deepEqual(wrong, { ok: false, reason: "invalid" });
    assert.deepEqual(unknown, { ok: false, reason: "invalid" });
    assert.deepEqual(malformed, { ok: false, reason: "invalid" });
  });

  it("locks the account after ten wrong passwords, even for the right one, without extending the lock", async () => {
    const admin = await account();
    for (let attempt = 0; attempt < MAX_FAILED_LOGINS; attempt++) {
      await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code: "" });
    }
    assert.equal((await findAccountByEmail(schema.pool, admin.email))?.locked, true);
    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" }), { ok: false, reason: "invalid" });

    const before = await schema.pool.query("SELECT locked_until FROM admin_users WHERE id = $1", [admin.id]);
    await attemptLogin(schema.pool, { email: admin.email, password: "wrong again", code: "" });
    const after = await schema.pool.query("SELECT locked_until FROM admin_users WHERE id = $1", [admin.id]);
    assert.equal(after.rows[0].locked_until.getTime(), before.rows[0].locked_until.getTime());

    await schema.pool.query("UPDATE admin_users SET locked_until = now() - interval '1 second' WHERE id = $1", [admin.id]);
    assert.ok((await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" })).ok);
  });

  it("a success resets the count of failures", async () => {
    const admin = await account();
    for (let attempt = 0; attempt < MAX_FAILED_LOGINS - 1; attempt++) {
      await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code: "" });
    }
    assert.ok((await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" })).ok);
    await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code: "" });
    assert.equal((await findAccountByEmail(schema.pool, admin.email))?.locked, false);
  });

  it("requires the authenticator code when the account has one, and never accepts a code twice", async () => {
    const admin = await account({ totp: true });
    const secret = admin.secret as string;
    const now = Date.now();

    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" }, () => now), { ok: false, reason: "invalid" });
    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "000000" }, () => now), { ok: false, reason: "invalid" });

    const code = totpCode(secret, stepAt(now));
    assert.ok((await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code }, () => now)).ok);
    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code }, () => now), { ok: false, reason: "invalid" });
  });

  it("a right code does not help with a wrong password", async () => {
    const admin = await account({ totp: true });
    const now = Date.now();
    const code = totpCode(admin.secret as string, stepAt(now));
    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code }, () => now), { ok: false, reason: "invalid" });
  });

  it("ends a session at its absolute limit, after idle time, on sign-out and when the account is disabled", async () => {
    const admin = await account();
    const live = await openSession(schema.pool, admin.id);
    assert.ok(await resolveSession(schema.pool, live.token));

    const expired = await openSession(schema.pool, admin.id);
    await schema.pool.query("UPDATE admin_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1", [hashToken(expired.token)]);
    assert.equal(await resolveSession(schema.pool, expired.token), null);

    const idle = await openSession(schema.pool, admin.id);
    await schema.pool.query("UPDATE admin_sessions SET last_seen_at = now() - interval '3 hours' WHERE token_hash = $1", [hashToken(idle.token)]);
    assert.equal(await resolveSession(schema.pool, idle.token), null);

    await closeSession(schema.pool, live.token);
    assert.equal(await resolveSession(schema.pool, live.token), null);

    const another = await openSession(schema.pool, admin.id);
    await setDisabled(schema.pool, admin.id, true);
    assert.equal(await resolveSession(schema.pool, another.token), null);
    assert.deepEqual(await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" }), { ok: false, reason: "invalid" });
    await setDisabled(schema.pool, admin.id, false);
    assert.ok((await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" })).ok);
  });

  it("refuses a token that was never issued, or that is the wrong size", async () => {
    assert.equal(await resolveSession(schema.pool, "x".repeat(43)), null);
    assert.equal(await resolveSession(schema.pool, ""), null);
    assert.equal(await resolveSession(schema.pool, "x".repeat(500)), null);
  });

  it("changing the password or the second factor signs the account out everywhere", async () => {
    const admin = await account();
    const first = await openSession(schema.pool, admin.id);
    await setPassword(schema.pool, admin.id, await hashPassword("a brand new passphrase!", FAST));
    assert.equal(await resolveSession(schema.pool, first.token), null);

    const second = await openSession(schema.pool, admin.id);
    await setTotpSecret(schema.pool, admin.id, generateTotpSecret());
    assert.equal(await resolveSession(schema.pool, second.token), null);

    await openSession(schema.pool, admin.id);
    assert.equal(await closeAllSessions(schema.pool, admin.id), 1);
  });

  it("keeps an audit trail of sign-ins, including the failures of real accounts", async () => {
    const admin = await account();
    await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code: "" });
    await attemptLogin(schema.pool, { email: admin.email, password: PASSWORD, code: "" });
    const rows = await schema.pool.query("SELECT action FROM admin_audit_log WHERE admin_email = $1 ORDER BY id", [admin.email]);
    assert.deepEqual(rows.rows.map((row) => row.action), ["login_failed", "login"]);
  });

  it("refuses a second account with the same e-mail", async () => {
    const admin = await account();
    await assert.rejects(createAdminAccount(schema.pool, { email: admin.email.toUpperCase(), passwordHash: "x", totpSecret: null }), /unique|duplicate/i);
  });
});
