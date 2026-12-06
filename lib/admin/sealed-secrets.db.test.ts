import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";

import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { loadKeys, sealedWith } from "../security/vault.ts";
import { attemptLogin } from "./login.ts";
import { hashPassword } from "./password.ts";
import { createAdminAccount, findAccountByEmail, listAccounts, sealStoredSecrets, setTotpSecret } from "./store.ts";
import { generateTotpSecret, stepAt, totpCode } from "./totp.ts";

const FAST = { log2N: 14, r: 8, p: 1 };
const PASSWORD = "a perfectly fine passphrase";
const skip = TEST_DATABASE_URL === undefined;

const hex = () => randomBytes(32).toString("hex");
const KEY_A = hex();
const KEY_B = hex();
const KEY_C = hex();

/** What the server's environment holds, for the test that follows. */
function setKeys(current: string | undefined, previous?: string): void {
  if (current === undefined) delete process.env.DATA_ENCRYPTION_KEY;
  else process.env.DATA_ENCRYPTION_KEY = current;
  if (previous === undefined) delete process.env.DATA_ENCRYPTION_KEY_PREVIOUS;
  else process.env.DATA_ENCRYPTION_KEY_PREVIOUS = previous;
}

describe("two-factor secrets are sealed in the database", { skip }, () => {
  let schema: TestSchema;
  let counter = 0;
  const saved = { current: process.env.DATA_ENCRYPTION_KEY, previous: process.env.DATA_ENCRYPTION_KEY_PREVIOUS };

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
  });
  after(async () => {
    setKeys(saved.current, saved.previous);
    await schema.drop();
  });
  beforeEach(async () => {
    setKeys(KEY_A);
    await schema.pool.query("TRUNCATE admin_users CASCADE");
  });

  async function account(totp: boolean) {
    const email = `admin${++counter}@example.com`;
    const secret = totp ? generateTotpSecret() : null;
    const admin = await createAdminAccount(schema.pool, { email, passwordHash: await hashPassword(PASSWORD, FAST), totpSecret: secret });
    return { ...admin, secret };
  }

  const rawSecret = async (id: number) => (await schema.pool.query<{ totp_secret: string | null }>("SELECT totp_secret FROM admin_users WHERE id = $1", [id])).rows[0].totp_secret;
  const login = (email: string, code: string, now = Date.now()) => attemptLogin(schema.pool, { email, password: PASSWORD, code }, () => now);
  const auditReasons = async (email: string) =>
    (await schema.pool.query<{ why: string }>("SELECT detail->>'why' AS why FROM admin_audit_log WHERE admin_email = $1 AND action = 'login_failed' ORDER BY id", [email])).rows.map((row) => row.why);

  it("stores nothing readable: the column holds a sealed value, and the account still reads back the real secret", async () => {
    const admin = await account(true);
    const raw = (await rawSecret(admin.id)) as string;
    assert.ok(raw.startsWith("enc:v1:"));
    assert.ok(!raw.includes(admin.secret as string));
    assert.equal(sealedWith(raw), loadKeys().current?.id);

    const read = await findAccountByEmail(schema.pool, admin.email);
    assert.equal(read?.totpSecret, admin.secret);
    assert.equal(read?.totpProblem, null);
    assert.deepEqual((await listAccounts(schema.pool)).map((a) => [a.totp, a.totpSealed]), [[true, true]]);
  });

  it("signs in with the authenticator code as before, and still refuses a wrong one", async () => {
    const admin = await account(true);
    const now = Date.now();
    assert.deepEqual(await login(admin.email, "000000", now), { ok: false, reason: "invalid" });
    assert.ok((await login(admin.email, totpCode(admin.secret as string, stepAt(now)), now)).ok);
  });

  it("an account without a second factor has nothing to seal", async () => {
    const admin = await account(false);
    assert.equal(await rawSecret(admin.id), null);
    assert.deepEqual((await listAccounts(schema.pool)).map((a) => [a.totp, a.totpSealed]), [[false, false]]);
    assert.ok((await login(admin.email, "")).ok);
  });

  it("a new second factor is sealed too, replaces the old one, and the old code stops working", async () => {
    const admin = await account(true);
    const fresh = generateTotpSecret();
    await setTotpSecret(schema.pool, admin.id, fresh);
    const raw = (await rawSecret(admin.id)) as string;
    assert.ok(raw.startsWith("enc:v1:") && !raw.includes(fresh));
    const now = Date.now();
    assert.deepEqual(await login(admin.email, totpCode(admin.secret as string, stepAt(now)), now), { ok: false, reason: "invalid" });
    assert.ok((await login(admin.email, totpCode(fresh, stepAt(now)), now)).ok);

    await setTotpSecret(schema.pool, admin.id, null);
    assert.equal(await rawSecret(admin.id), null);
  });

  it("without a key it does not store a second factor in the clear, and says what to do", async () => {
    setKeys(undefined);
    await assert.rejects(createAdminAccount(schema.pool, { email: "nokey@example.com", passwordHash: "x", totpSecret: generateTotpSecret() }), /DATA_ENCRYPTION_KEY n'est pas défini/);
    assert.equal((await schema.pool.query("SELECT 1 FROM admin_users")).rowCount, 0, "no half-created account");

    setKeys(KEY_A);
    const admin = await account(true);
    const before = await rawSecret(admin.id);
    setKeys(undefined);
    await assert.rejects(setTotpSecret(schema.pool, admin.id, generateTotpSecret()), /DATA_ENCRYPTION_KEY/);
    assert.equal(await rawSecret(admin.id), before, "the old secret is untouched");
    await setTotpSecret(schema.pool, admin.id, null); // removing one needs no key
    assert.equal(await rawSecret(admin.id), null);

    await createAdminAccount(schema.pool, { email: "plain@example.com", passwordHash: "x", totpSecret: null }); // no second factor, no key needed
  });

  it("a malformed key is an error, not a silent fallback to the clear", async () => {
    setKeys("not a key");
    await assert.rejects(createAdminAccount(schema.pool, { email: "bad@example.com", passwordHash: "x", totpSecret: generateTotpSecret() }), /n'est pas une clé valide/);
  });

  describe("when the server cannot open a secret, signing in is refused, never reduced to the password", () => {
    it("with no key at all", async () => {
      const admin = await account(true);
      const now = Date.now();
      const code = totpCode(admin.secret as string, stepAt(now));
      setKeys(undefined);

      const read = await findAccountByEmail(schema.pool, admin.email);
      assert.equal(read?.totpSecret, null);
      assert.equal(read?.totpProblem?.code, "unknown_key");

      assert.deepEqual(await login(admin.email, code, now), { ok: false, reason: "unreadable_second_factor" });
      assert.deepEqual(await login(admin.email, "", now), { ok: false, reason: "unreadable_second_factor" }, "without a code too: the password alone is not enough");
      assert.deepEqual(await auditReasons(admin.email), ["second_factor_unreadable", "second_factor_unreadable"]);

      setKeys(KEY_A);
      assert.ok((await login(admin.email, code, now)).ok, "with the key back, the same code works: nothing was lost");
    });

    it("with another key", async () => {
      const admin = await account(true);
      setKeys(KEY_B);
      assert.deepEqual(await login(admin.email, "123456"), { ok: false, reason: "unreadable_second_factor" });
    });

    it("is neither counted against the account nor said to a person who has the wrong password", async () => {
      const admin = await account(true);
      setKeys(undefined);
      for (let i = 0; i < 12; i++) await login(admin.email, "123456");
      const row = (await schema.pool.query("SELECT failed_logins, locked_until FROM admin_users WHERE id = $1", [admin.id])).rows[0];
      assert.equal(Number(row.failed_logins), 0);
      assert.equal(row.locked_until, null, "a server problem must not lock the administrator out");

      const wrong = await attemptLogin(schema.pool, { email: admin.email, password: "wrong password here", code: "" });
      assert.deepEqual(wrong, { ok: false, reason: "invalid" }, "only someone who knows the password learns anything");
    });

    it("when a sealed secret is copied from one account into another", async () => {
      const alice = await account(true);
      const mallory = await account(true);
      const now = Date.now();
      // Someone who can write to the table puts a second factor they hold into the administrator's row.
      await schema.pool.query("UPDATE admin_users SET totp_secret = (SELECT totp_secret FROM admin_users WHERE id = $2) WHERE id = $1", [alice.id, mallory.id]);

      const outcome = await login(alice.email, totpCode(mallory.secret as string, stepAt(now)), now);
      assert.deepEqual(outcome, { ok: false, reason: "unreadable_second_factor" });
      assert.equal((await findAccountByEmail(schema.pool, alice.email))?.totpProblem?.code, "tampered");
      assert.ok((await login(mallory.email, totpCode(mallory.secret as string, stepAt(now)), now)).ok, "her own account is not affected");
    });

    it("when the value was changed", async () => {
      const admin = await account(true);
      const raw = (await rawSecret(admin.id)) as string;
      const parts = raw.split(":");
      parts[5] = (parts[5][0] === "A" ? "B" : "A") + parts[5].slice(1);
      await schema.pool.query("UPDATE admin_users SET totp_secret = $2 WHERE id = $1", [admin.id, parts.join(":")]);
      assert.deepEqual(await login(admin.email, "123456"), { ok: false, reason: "unreadable_second_factor" });
    });
  });

  describe("sealing what was stored before sealing existed (npm run admin -- encrypt-secrets)", () => {
    async function legacy() {
      const admin = await account(false);
      const secret = generateTotpSecret();
      await schema.pool.query("UPDATE admin_users SET totp_secret = $2 WHERE id = $1", [admin.id, secret]);
      return { ...admin, secret };
    }

    it("a secret in the clear still signs in, with or without a key, so deploying locks nobody out", async () => {
      const admin = await legacy();
      const now = Date.now();
      for (const [index, key] of [undefined, KEY_A].entries()) {
        setKeys(key);
        const at = now + index * 60_000; // a code is good once, so each sign-in has its own
        assert.ok((await login(admin.email, totpCode(admin.secret, stepAt(at)), at)).ok);
      }
      assert.deepEqual((await listAccounts(schema.pool)).map((a) => [a.totp, a.totpSealed]), [[true, false]], "and the list says it is not sealed");
    });

    it("seals it, keeps it working, and does nothing the second time", async () => {
      const admin = await legacy();
      const other = await account(true);
      const otherRaw = await rawSecret(other.id);

      assert.deepEqual(await sealStoredSecrets(schema.pool), { sealed: 1, resealed: 0, unchanged: 1, unreadable: [] });
      const raw = (await rawSecret(admin.id)) as string;
      assert.ok(raw.startsWith("enc:v1:") && !raw.includes(admin.secret));
      assert.equal(await rawSecret(other.id), otherRaw, "what was already sealed is not rewritten");
      assert.equal((await findAccountByEmail(schema.pool, admin.email))?.totpSecret, admin.secret);
      assert.ok((await login(admin.email, totpCode(admin.secret, stepAt(Date.now())))).ok, "the same secret still signs in");

      assert.deepEqual(await sealStoredSecrets(schema.pool), { sealed: 0, resealed: 0, unchanged: 2, unreadable: [] });
      assert.equal(await rawSecret(admin.id), raw);
    });

    it("needs the key, and leaves everything as it was without it", async () => {
      const admin = await legacy();
      setKeys(undefined);
      await assert.rejects(sealStoredSecrets(schema.pool), /DATA_ENCRYPTION_KEY n'est pas défini/);
      assert.equal(await rawSecret(admin.id), admin.secret);
    });
  });

  describe("changing the key", () => {
    it("the old key, listed as previous, still opens everything while the new one seals again", async () => {
      const admin = await account(true);
      const oldRaw = (await rawSecret(admin.id)) as string;
      const now = Date.now();
      const code = totpCode(admin.secret as string, stepAt(now));

      setKeys(KEY_B, KEY_A);
      assert.equal((await findAccountByEmail(schema.pool, admin.email))?.totpSecret, admin.secret);
      assert.deepEqual(await sealStoredSecrets(schema.pool), { sealed: 0, resealed: 1, unchanged: 0, unreadable: [] });
      const newRaw = (await rawSecret(admin.id)) as string;
      assert.notEqual(newRaw, oldRaw);
      assert.equal(sealedWith(newRaw), loadKeys().current?.id);

      setKeys(KEY_B); // the old key can now be dropped
      assert.ok((await login(admin.email, code, now)).ok);
      setKeys(KEY_A);
      assert.deepEqual(await login(admin.email, totpCode(admin.secret as string, stepAt(now + 30_000)), now + 30_000), { ok: false, reason: "unreadable_second_factor" }, "the old key alone no longer opens it");
    });

    it("a secret no listed key can open is reported and left exactly as it is", async () => {
      const admin = await account(true);
      const raw = await rawSecret(admin.id);
      setKeys(KEY_C);
      const report = await sealStoredSecrets(schema.pool);
      assert.deepEqual(report, { sealed: 0, resealed: 0, unchanged: 0, unreadable: [admin.email] });
      assert.equal(await rawSecret(admin.id), raw);
    });
  });
});
