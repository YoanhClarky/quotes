import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { getMessages } from "../i18n/messages.ts";
import { CODE_MAX_ATTEMPTS } from "./codes.ts";
import { unknownAddressFailures } from "./limits.ts";
import { MemoryTransport } from "./mailer.ts";
import {
  changePassword,
  deleteAccount,
  flushMail,
  forgotPassword,
  login,
  register,
  resendVerification,
  resetPassword,
  signOutEverywhere,
  updateName,
  verifyEmail,
  type AccountDeps,
} from "./service.ts";
import { closeSession, findUserByEmail, resolveSession } from "./store.ts";

const skip = TEST_DATABASE_URL === undefined;
const PASSWORD = "a perfectly fine passphrase";

describe("visitor accounts against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  let mail: MemoryTransport;
  let deps: AccountDeps;
  let counter = 0;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    await schema.drop();
  });
  beforeEach(() => {
    mail = new MemoryTransport();
    deps = { db: schema.pool, send: async (message) => (await mail.send(message), true) };
  });

  const address = () => `visitor${++counter}@example.test`;

  /** A confirmed account, ready to sign in. */
  async function confirmed(email = address(), locale: "en" | "fr" = "en") {
    assert.deepEqual(await register(deps, { email, password: PASSWORD, name: "Ada", locale }), { ok: true });
    await flushMail();
    const code = mail.lastCode(email);
    assert.ok(code, "a code was sent");
    assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: true });
    return email;
  }

  /** Makes the last code old enough to ask for another (the one-a-minute rule), without waiting a minute. */
  const ageCodes = () => schema.pool.query("UPDATE user_codes SET created_at = created_at - interval '2 minutes'");

  describe("signing up and confirming the address", () => {
    it("creates the account unconfirmed, sends a 6-digit code, and keeps only a hash of it", async () => {
      const email = address();
      assert.deepEqual(await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" }), { ok: true });
      await flushMail();
      const code = mail.lastCode(email) as string;
      assert.match(code, /^\d{6}$/);
      const user = await findUserByEmail(schema.pool, email);
      assert.equal(user?.emailVerified, false);
      const stored = await schema.pool.query("SELECT code_hash FROM user_codes");
      assert.notEqual(stored.rows[0].code_hash, code);
      assert.match(stored.rows[0].code_hash, /^[0-9a-f]{64}$/);
      const hash = (await schema.pool.query("SELECT password_hash FROM users WHERE email = $1", [email])).rows[0].password_hash;
      assert.match(hash, /^scrypt\$16\$8\$1\$/);
    });

    it("writes the e-mail in the language of the page, and escapes the name in the HTML", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "<b>Zoe</b>", locale: "fr" });
      await flushMail();
      const message = mail.to(email)[0];
      const french = await getMessages("fr");
      assert.equal(message.subject, french.email.verification.subject);
      assert.ok(message.html.includes("&lt;b&gt;Zoe&lt;/b&gt;"));
      assert.ok(!message.html.includes("<b>Zoe</b>"));
      assert.match(message.html, /<html lang="fr" dir="ltr">/);
    });

    it("answers the same whether or not the address already has an account, and tells that owner instead", async () => {
      const email = await confirmed();
      mail.clear();
      assert.deepEqual(await register(deps, { email, password: "another long passphrase!", name: "Mallory", locale: "en" }), { ok: true });
      await flushMail();
      const english = await getMessages("en");
      assert.equal(mail.to(email)[0].subject, english.email.exists.subject);
      assert.equal(mail.lastCode(email), null, "no code goes to a confirmed address");
      // The existing account is untouched: its password still works, the stranger's does not.
      assert.equal((await login(deps, { email, password: PASSWORD, locale: "en" })).ok, true);
      assert.equal((await login(deps, { email, password: "another long passphrase!", locale: "en" })).ok, false);
    });

    it("sends a new code when somebody registers again with an address that was never confirmed", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      await ageCodes();
      mail.clear();
      assert.deepEqual(await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" }), { ok: true });
      await flushMail();
      assert.ok(mail.lastCode(email));
      assert.equal(Number((await schema.pool.query("SELECT count(*) FROM users WHERE email = $1", [email])).rows[0].count), 1);
    });

    it("refuses a bad e-mail, a bad name and a weak password, saying which", async () => {
      const base = { email: address(), password: PASSWORD, name: "Ada", locale: "en" as const };
      assert.deepEqual(await register(deps, { ...base, email: "not-an-email" }), { ok: false, error: "email" });
      assert.deepEqual(await register(deps, { ...base, name: "   " }), { ok: false, error: "name" });
      assert.deepEqual(await register(deps, { ...base, name: "x".repeat(61) }), { ok: false, error: "name" });
      assert.deepEqual(await register(deps, { ...base, password: "short" }), { ok: false, error: "password", issue: "short" });
      assert.deepEqual(await register(deps, { ...base, password: "aaaaaaaaaaaaaaaa" }), { ok: false, error: "password", issue: "repetitive" });
      assert.deepEqual(await register(deps, { ...base, email: "ada.lovelace@example.test", password: "my ada.lovelace password" }), { ok: false, error: "password", issue: "email" });
      assert.equal(await findUserByEmail(schema.pool, base.email), null);
    });

    it("accepts the e-mail in any case, and the code with spaces in it", async () => {
      const email = address();
      await register(deps, { email: ` ${email.toUpperCase()} `, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      assert.deepEqual(await verifyEmail(deps, { email: email.toUpperCase(), code: `${code.slice(0, 3)} ${code.slice(3)}` }), { ok: true });
    });

    it("refuses a wrong code, and a code that was already used", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      const wrong = code === "000000" ? "000001" : "000000";
      assert.deepEqual(await verifyEmail(deps, { email, code: wrong }), { ok: false });
      assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: true });
      assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: false }, "a code works once");
    });

    it(`gives up after ${CODE_MAX_ATTEMPTS} tries: even the right code is then refused`, async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      const wrong = code === "000000" ? "000001" : "000000";
      for (let attempt = 0; attempt < CODE_MAX_ATTEMPTS; attempt++) assert.deepEqual(await verifyEmail(deps, { email, code: wrong }), { ok: false });
      assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: false });
    });

    it("counts simultaneous tries too: they cannot get past the limit together", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      const wrong = code === "000000" ? "000001" : "000000";
      await Promise.all(Array.from({ length: 12 }, () => verifyEmail(deps, { email, code: wrong })));
      const attempts = (await schema.pool.query("SELECT attempts FROM user_codes")).rows.at(-1).attempts;
      assert.equal(attempts, CODE_MAX_ATTEMPTS);
      assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: false });
    });

    it("refuses a code that has expired", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      await schema.pool.query("UPDATE user_codes SET expires_at = now() - interval '1 second'");
      assert.deepEqual(await verifyEmail(deps, { email, code }), { ok: false });
    });

    it("an unknown address and a wrong code are the same refusal", async () => {
      assert.deepEqual(await verifyEmail(deps, { email: "nobody@example.test", code: "123456" }), { ok: false });
    });

    it("sends at most one code a minute and five an hour, and a new code replaces the old one", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const first = mail.lastCode(email) as string;
      mail.clear();
      await resendVerification(deps, { email, locale: "en" });
      await flushMail();
      assert.equal(mail.to(email).length, 0, "too soon: nothing sent");

      await ageCodes();
      await resendVerification(deps, { email, locale: "en" });
      await flushMail();
      const second = mail.lastCode(email) as string;
      assert.ok(second);
      if (second !== first) assert.deepEqual(await verifyEmail(deps, { email, code: first }), { ok: false }, "the old code no longer works");
      assert.deepEqual(await verifyEmail(deps, { email, code: second }), { ok: true });

      // Five in an hour, then no more, however long ago the last one was.
      const other = address();
      await register(deps, { email: other, password: PASSWORD, name: "Ada", locale: "en" });
      for (let round = 0; round < 6; round++) {
        await ageCodes();
        await resendVerification(deps, { email: other, locale: "en" });
      }
      await flushMail();
      assert.equal(mail.to(other).length, 5);
    });

    it("says nothing about an address that has no account, or one already confirmed", async () => {
      mail.clear();
      await resendVerification(deps, { email: "nobody@example.test", locale: "en" });
      const email = await confirmed();
      mail.clear();
      await resendVerification(deps, { email, locale: "en" });
      await flushMail();
      assert.equal(mail.outbox.length, 0);
    });
  });

  describe("signing in", () => {
    it("opens a session that resolves back to the person, for the right password once confirmed", async () => {
      const email = await confirmed();
      const result = await login(deps, { email: email.toUpperCase(), password: PASSWORD, locale: "en" });
      assert.ok(result.ok);
      const identity = await resolveSession(schema.pool, result.token);
      assert.equal(identity?.email, email);
      assert.equal(identity?.displayName, "Ada");
      assert.equal(identity?.emailVerified, true);
      assert.ok(result.expiresAt.getTime() > Date.now() + 29 * 24 * 3600 * 1000);
      const stored = await schema.pool.query("SELECT token_hash FROM user_sessions WHERE user_id = $1", [result.user.id]);
      assert.ok(!stored.rows.some((row) => row.token_hash === result.token));
    });

    it("an unknown address and a wrong password are the same answer", async () => {
      const email = await confirmed();
      assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
      assert.deepEqual(await login(deps, { email: "nobody@example.test", password: PASSWORD, locale: "en" }), { ok: false, error: "invalid" });
      assert.deepEqual(await login(deps, { email: "not-an-email", password: PASSWORD, locale: "en" }), { ok: false, error: "invalid" });
    });

    it("says the address is not confirmed only once the password is right, and sends a new code", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
      await ageCodes();
      mail.clear();
      assert.deepEqual(await login(deps, { email, password: PASSWORD, locale: "en" }), { ok: false, error: "unverified" });
      await flushMail();
      assert.ok(mail.lastCode(email));
    });

    it("locks the account after five wrong passwords, even for the right one, for longer each time", async () => {
      const email = await confirmed();
      for (let attempt = 0; attempt < 5; attempt++) assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
      const locked = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.equal(locked.ok, false);
      assert.ok(!locked.ok && locked.error === "locked" && locked.retryAfterSeconds > 50 && locked.retryAfterSeconds <= 60);

      await schema.pool.query("UPDATE users SET locked_until = now() - interval '1 second' WHERE email = $1", [email]);
      assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
      const second = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(!second.ok && second.error === "locked" && second.retryAfterSeconds > 100 && second.retryAfterSeconds <= 120, "the second lock is two minutes");

      await schema.pool.query("UPDATE users SET locked_until = NULL WHERE email = $1", [email]);
      assert.ok((await login(deps, { email, password: PASSWORD, locale: "en" })).ok);
      assert.equal((await findUserByEmail(schema.pool, email))?.failedLogins, 0, "a success forgives");
    });

    it("locks an address that has no account in the same way, so a lock reveals nothing", async () => {
      const email = "ghost@example.test";
      unknownAddressFailures().recordFailure("reset-me", 0);
      for (let attempt = 0; attempt < 5; attempt++) assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
      const locked = await login(deps, { email, password: "wrong password here", locale: "en" });
      assert.ok(!locked.ok && locked.error === "locked" && locked.retryAfterSeconds > 50);
    });

    it("refuses a disabled account, once the password is right", async () => {
      const email = await confirmed();
      await schema.pool.query("UPDATE users SET disabled_at = now() WHERE email = $1", [email]);
      assert.deepEqual(await login(deps, { email, password: PASSWORD, locale: "en" }), { ok: false, error: "disabled" });
      assert.deepEqual(await login(deps, { email, password: "wrong password here", locale: "en" }), { ok: false, error: "invalid" });
    });

    it("a session ends on sign-out, at its limits, and when the account is disabled", async () => {
      const email = await confirmed();
      const first = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(first.ok);
      await closeSession(schema.pool, first.token);
      assert.equal(await resolveSession(schema.pool, first.token), null);

      const second = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(second.ok);
      await schema.pool.query("UPDATE user_sessions SET last_seen_at = now() - interval '15 days'");
      assert.equal(await resolveSession(schema.pool, second.token), null, "idle for 15 days");

      const third = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(third.ok);
      await schema.pool.query("UPDATE users SET disabled_at = now() WHERE email = $1", [email]);
      assert.equal(await resolveSession(schema.pool, third.token), null);
    });

    it("clears old sessions at each sign-in, and refuses a token nobody was given", async () => {
      const email = await confirmed();
      const old = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(old.ok);
      await schema.pool.query("UPDATE user_sessions SET expires_at = now() - interval '1 second'");
      await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.equal(Number((await schema.pool.query("SELECT count(*) FROM user_sessions WHERE token_hash = $1", [await sha(old.token)])).rows[0].count), 0);
      assert.equal(await resolveSession(schema.pool, "x".repeat(43)), null);
      assert.equal(await resolveSession(schema.pool, ""), null);
    });
  });

  describe("forgotten password", () => {
    it("a code by e-mail chooses a new password, ends every session and confirms the address", async () => {
      const email = await confirmed();
      const before = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(before.ok);
      await ageCodes();
      mail.clear();
      await forgotPassword(deps, { email, locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      assert.equal(mail.to(email)[0].subject, (await getMessages("en")).email.reset.subject);

      assert.deepEqual(await resetPassword(deps, { email, code: "000000" === code ? "000001" : "000000", newPassword: "a brand new passphrase!" }), { ok: false, error: "code" });
      assert.deepEqual(await resetPassword(deps, { email, code, newPassword: "a brand new passphrase!" }), { ok: true });
      assert.equal(await resolveSession(schema.pool, before.token), null, "the old session ended");
      assert.equal((await login(deps, { email, password: PASSWORD, locale: "en" })).ok, false);
      assert.equal((await login(deps, { email, password: "a brand new passphrase!", locale: "en" })).ok, true);
      await flushMail();
      assert.equal(mail.to(email)[0].subject, (await getMessages("en")).email.changed.subject);
    });

    it("says nothing for an address with no account, and a code is of no use for another purpose", async () => {
      mail.clear();
      await forgotPassword(deps, { email: "nobody@example.test", locale: "en" });
      await flushMail();
      assert.equal(mail.outbox.length, 0);
      assert.deepEqual(await resetPassword(deps, { email: "nobody@example.test", code: "123456", newPassword: "a brand new passphrase!" }), { ok: false, error: "code" });

      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      const verification = mail.lastCode(email) as string;
      assert.deepEqual(await resetPassword(deps, { email, code: verification, newPassword: "a brand new passphrase!" }), { ok: false, error: "code" });
    });

    it("refuses a weak new password before it spends the code", async () => {
      const email = await confirmed();
      await ageCodes();
      await forgotPassword(deps, { email, locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      assert.deepEqual(await resetPassword(deps, { email, code, newPassword: "short" }), { ok: false, error: "password", issue: "short" });
      assert.deepEqual(await resetPassword(deps, { email, code, newPassword: "a brand new passphrase!" }), { ok: true }, "the code was not spent");
    });

    it("lets somebody whose address was never confirmed reset, which confirms it", async () => {
      const email = address();
      await register(deps, { email, password: PASSWORD, name: "Ada", locale: "en" });
      await flushMail();
      await ageCodes();
      await forgotPassword(deps, { email, locale: "en" });
      await flushMail();
      const code = mail.lastCode(email) as string;
      assert.deepEqual(await resetPassword(deps, { email, code, newPassword: "a brand new passphrase!" }), { ok: true });
      assert.equal((await findUserByEmail(schema.pool, email))?.emailVerified, true);
    });
  });

  describe("the person's own settings", () => {
    it("changing the password ends the other sessions and keeps the one that asked", async () => {
      const email = await confirmed();
      const here = await login(deps, { email, password: PASSWORD, locale: "en" });
      const elsewhere = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(here.ok && elsewhere.ok);
      assert.deepEqual(await changePassword(deps, here.user.id, { current: "not the password at all", next: "a brand new passphrase!" }), { ok: false, error: "wrong_password" });
      assert.deepEqual(await changePassword(deps, here.user.id, { current: PASSWORD, next: "short" }), { ok: false, error: "password", issue: "short" });
      assert.deepEqual(await changePassword(deps, here.user.id, { current: PASSWORD, next: "a brand new passphrase!", keepToken: here.token }), { ok: true });
      assert.ok(await resolveSession(schema.pool, here.token));
      assert.equal(await resolveSession(schema.pool, elsewhere.token), null);
      assert.equal((await login(deps, { email, password: "a brand new passphrase!", locale: "en" })).ok, true);
    });

    it("changes the name, within limits, and signs out everywhere on request", async () => {
      const email = await confirmed();
      const session = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(session.ok);
      assert.deepEqual(await updateName(deps, session.user.id, "  Ada   Lovelace "), { ok: true });
      assert.equal((await resolveSession(schema.pool, session.token))?.displayName, "Ada Lovelace");
      assert.deepEqual(await updateName(deps, session.user.id, ""), { ok: false, error: "name" });
      assert.equal(await signOutEverywhere(deps, session.user.id), 1);
      assert.equal(await resolveSession(schema.pool, session.token), null);
    });

    it("deletes the account and everything in it, but only with the password", async () => {
      const email = await confirmed();
      const session = await login(deps, { email, password: PASSWORD, locale: "en" });
      assert.ok(session.ok);
      await schema.pool.query("INSERT INTO collections (user_id, name) VALUES ($1, 'Mine')", [session.user.id]);
      await schema.pool.query(`INSERT INTO creations (user_id, design) VALUES ($1, '{"v":1}')`, [session.user.id]);

      assert.deepEqual(await deleteAccount(deps, session.user.id, "not the password at all"), { ok: false, error: "wrong_password" });
      assert.ok(await findUserByEmail(schema.pool, email));
      assert.deepEqual(await deleteAccount(deps, session.user.id, PASSWORD), { ok: true });
      assert.equal(await findUserByEmail(schema.pool, email), null);
      for (const table of ["user_sessions", "user_codes", "collections", "creations"]) {
        assert.equal(Number((await schema.pool.query(`SELECT count(*) FROM ${table} WHERE user_id = $1`, [session.user.id])).rows[0].count), 0, table);
      }
      assert.equal(await resolveSession(schema.pool, session.token), null);
      assert.deepEqual(await deleteAccount(deps, session.user.id, PASSWORD), { ok: false, error: "not_found" });
    });
  });
});

async function sha(token: string): Promise<string> {
  const { hashToken } = await import("../admin/store.ts");
  return hashToken(token);
}
