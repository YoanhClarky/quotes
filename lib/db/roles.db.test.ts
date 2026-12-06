import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import type { PoolClient } from "pg";

import { attemptLogin } from "../admin/login.ts";
import { hashPassword } from "../admin/password.ts";
import { adminSchemaReady, createAdminAccount, recordAudit } from "../admin/store.ts";
import { deleteMyReview, listPublishedReviews, saveReview } from "../account/reviews.ts";
import { activityReady, markEventsSeen, recentEvents, recordVisualEvent, unseenCount } from "../visual/activity.ts";
import { applyGrants, createRole, inspectRole, newPassword, roleProblems, scramVerifier, setRolePassword } from "./roles.ts";
import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "./testing.ts";

const skip = TEST_DATABASE_URL === undefined;
const FAST = { log2N: 14, r: 8, p: 1 };
const INSUFFICIENT = "42501";
const NO_ROLES = "the test database account cannot create roles";

/**
 * Everything happens in one transaction that is rolled back at the end: the role is created, given its grants, and the
 * test then acts as that role (`SET LOCAL ROLE`). Nothing is left in the cluster. A test account that may not create
 * roles skips these tests instead of failing them.
 */
describe("the application's database role", { skip }, () => {
  let schema: TestSchema;
  let client: PoolClient;
  let role: string;
  let schemaName: string;
  let allowed = false;

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
    allowed = (await schema.pool.query<{ ok: boolean }>("SELECT rolsuper OR rolcreaterole AS ok FROM pg_roles WHERE rolname = current_user")).rows[0].ok;
  });
  after(async () => {
    await schema.drop();
  });
  beforeEach(async () => {
    client = await schema.pool.connect();
    if (!allowed) return;
    await client.query("BEGIN");
    schemaName = (await client.query<{ s: string }>("SELECT current_schema() AS s")).rows[0].s;
    role = `qtest_app_${randomBytes(5).toString("hex")}`;
    await createRole(client, role, newPassword());
    await applyGrants(client, role);
  });
  afterEach(async () => {
    if (allowed) await client.query("ROLLBACK");
    client.release();
  });

  /** Acts as the application role from here on, until `asOwner`. */
  async function asApp(): Promise<void> {
    try {
      await client.query("SAVEPOINT switching");
      await client.query(`SET LOCAL ROLE ${role}`);
    } catch {
      // A role that can create roles (without being a superuser) may not be allowed to become the new one until it says so.
      await client.query("ROLLBACK TO SAVEPOINT switching");
      await client.query(`GRANT ${role} TO CURRENT_USER`);
      await client.query(`SET LOCAL ROLE ${role}`);
    }
  }
  const asOwner = () => client.query("RESET ROLE");

  /** What the database answers to a statement: "ok", or the error code. The transaction goes on either way. */
  async function attempt(sql: string, params: unknown[] = []): Promise<string> {
    await client.query("SAVEPOINT attempt");
    try {
      await client.query(sql, params);
      await client.query("RELEASE SAVEPOINT attempt");
      return "ok";
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT attempt");
      return (error as { code?: string }).code ?? "error";
    }
  }

  it("is made able to connect and to do nothing else: no superuser, no creating roles or databases, no replication", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    const row = (await client.query("SELECT rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls, rolinherit FROM pg_roles WHERE rolname = $1", [role])).rows[0];
    assert.equal(row.rolcanlogin, true);
    for (const power of ["rolsuper", "rolcreaterole", "rolcreatedb", "rolreplication", "rolbypassrls"]) assert.equal(row[power], false, power);

    // Only a superuser can read the stored password; when it can be read, it is a verifier, never the password.
    if ((await client.query("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")).rows[0].rolsuper) {
      const stored = (await client.query("SELECT rolpassword FROM pg_authid WHERE rolname = $1", [role])).rows[0].rolpassword as string;
      assert.match(stored, /^SCRAM-SHA-256\$4096:/);
    }
  });

  it("sends the very verifier PostgreSQL itself makes from a password: same salt, same password, same bytes", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    if (!(await client.query("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")).rows[0].rolsuper) return t.skip("only a superuser can read stored passwords");
    const password = newPassword();
    const other = `${role}_b`;
    await client.query(`CREATE ROLE ${other} LOGIN PASSWORD '${password}'`); // the server hashes it (a throw-away role, rolled back)
    const made = (await client.query("SELECT rolpassword FROM pg_authid WHERE rolname = $1", [other])).rows[0].rolpassword as string;
    const parts = /^SCRAM-SHA-256\$(\d+):([^$]+)\$/.exec(made);
    if (!parts) return t.skip("this server does not hash passwords with SCRAM-SHA-256");
    assert.equal(scramVerifier(password, Buffer.from(parts[2], "base64"), Number(parts[1])), made);
  });

  it("can be made, and given a new password, by an owner that only holds CREATEROLE: the usual server setup, no superuser", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    const creator = `${role}_owner`;
    await client.query(`CREATE ROLE ${creator} LOGIN CREATEROLE`);
    try {
      await client.query("SAVEPOINT switching");
      await client.query(`SET LOCAL ROLE ${creator}`);
    } catch {
      await client.query("ROLLBACK TO SAVEPOINT switching");
      await client.query(`GRANT ${creator} TO CURRENT_USER`);
      await client.query(`SET LOCAL ROLE ${creator}`);
    }
    assert.equal((await client.query("SELECT rolsuper FROM pg_roles WHERE rolname = current_user")).rows[0].rolsuper, false, "really not a superuser");

    const made = `${role}_c`;
    await createRole(client, made, newPassword());
    await setRolePassword(client, made, newPassword()); // the step that used to be refused: "permission denied to alter role"
    await setRolePassword(client, made, newPassword());
    const row = (await client.query("SELECT rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls FROM pg_roles WHERE rolname = $1", [made])).rows[0];
    assert.deepEqual(row, { rolcanlogin: true, rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false, rolbypassrls: false }, "still limited after the new password");
  });

  it("reads and writes rows through the application's own functions", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    const user = (await client.query("INSERT INTO users (email, display_name, password_hash, email_verified_at) VALUES ('ada@example.test', 'Ada', 'x', now()) RETURNING id")).rows[0].id as string;

    assert.deepEqual(await saveReview(client, user, { rating: 5, comment: "Lovely", authorName: "Ada", locale: "en" }), { created: true });
    assert.deepEqual(await saveReview(client, user, { rating: 4, comment: "Lovely", authorName: "Ada", locale: "en" }), { created: false });
    assert.deepEqual(await listPublishedReviews(client, { limit: 5, preferLocale: "en" }), []);
    assert.equal(await deleteMyReview(client, user), true);

    assert.equal(await activityReady(client), true);
    await recordVisualEvent(client, { kind: "download", format: "square", background: "clay", font: "serif", textSource: "library", locale: "en", signedIn: true });
    assert.equal((await client.query("SELECT count(*)::int AS n FROM visual_events")).rows[0].n, 1);

    await recordAudit(client, { adminEmail: "root@example.test", action: "test", detail: { a: 1 } });
    assert.equal((await client.query("SELECT count(*)::int AS n FROM admin_audit_log")).rows[0].n, 1);

    assert.equal(await attempt("INSERT INTO themes (slug, name, description) VALUES ('calm', '{\"en\": \"Calm\"}', '{\"en\": \"Calm\"}')"), "ok");
    assert.equal(await attempt("UPDATE themes SET category = 'general' WHERE slug = 'calm'"), "ok");
    assert.equal(await attempt("DELETE FROM themes WHERE slug = 'calm'"), "ok");
    assert.equal(await attempt("UPDATE users SET display_name = 'Ada L.' WHERE id = $1", [user]), "ok");
    assert.equal(await attempt("DELETE FROM users WHERE id = $1", [user]), "ok");
  });

  it("signs an administrator in and out, with a second factor missing or not: the whole sign-in path is rows", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    const password = "a perfectly fine passphrase";
    await createAdminAccount(client, { email: "root@example.test", passwordHash: await hashPassword(password, FAST), totpSecret: null });
    assert.equal(await adminSchemaReady(client), true);
    const outcome = await attemptLogin(client, { email: "root@example.test", password, code: "" });
    assert.ok(outcome.ok);
    assert.equal(await unseenCount(client, "root@example.test"), 0);
    await markEventsSeen(client, "root@example.test");
    assert.deepEqual(await recentEvents(client, "root@example.test", 5), []);
  });

  it("cannot change the structure of the database, whatever is sent to it", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    const refused = [
      "CREATE TABLE evil (x int)",
      "CREATE INDEX evil_idx ON users (email)",
      "CREATE FUNCTION evil() RETURNS int LANGUAGE sql AS 'SELECT 1'",
      "ALTER TABLE users ADD COLUMN evil int",
      "ALTER TABLE users DROP COLUMN email",
      "ALTER TABLE users RENAME TO evil",
      "DROP TABLE users",
      "DROP TABLE reviews CASCADE",
      "TRUNCATE users CASCADE",
      "TRUNCATE quotes",
      `DROP SCHEMA ${schemaName} CASCADE`,
      "CREATE SCHEMA evil",
      "CREATE ROLE evil LOGIN SUPERUSER",
      "ALTER ROLE CURRENT_USER SUPERUSER",
      "CREATE TRIGGER evil BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION suppress_redundant_updates_trigger()",
    ];
    for (const sql of refused) assert.equal(await attempt(sql), INSUFFICIENT, sql);
  });

  it("does not touch the record of migrations at all, yet can still ask whether a table exists", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    for (const sql of ["SELECT * FROM schema_migrations", "INSERT INTO schema_migrations (name) VALUES ('x')", "UPDATE schema_migrations SET name = 'y'", "DELETE FROM schema_migrations", "TRUNCATE schema_migrations"]) {
      assert.equal(await attempt(sql), INSUFFICIENT, sql);
    }
    assert.equal(await adminSchemaReady(client), true);
  });

  it("can add to the audit trail and the statistics and read them, but not edit or erase them: an attack cannot cover its tracks", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    await recordAudit(client, { adminEmail: "root@example.test", action: "login" });
    await recordVisualEvent(client, { kind: "save", format: "square", background: "clay", font: "serif", textSource: "own", locale: "fr", signedIn: false });
    for (const table of ["admin_audit_log", "visual_events"]) {
      assert.equal(await attempt(`SELECT count(*) FROM ${table}`), "ok", `read ${table}`);
      assert.equal(await attempt(`UPDATE ${table} SET at = now() - interval '1 year'`), INSUFFICIENT, `update ${table}`);
      assert.equal(await attempt(`DELETE FROM ${table}`), INSUFFICIENT, `delete ${table}`);
      assert.equal(await attempt(`TRUNCATE ${table}`), INSUFFICIENT, `truncate ${table}`);
    }
  });

  it("gets a table made later only when its grants are applied again, and the rules still hold then", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await client.query("CREATE TABLE later (id int PRIMARY KEY, note text)");
    await asApp();
    assert.equal(await attempt("SELECT * FROM later"), INSUFFICIENT, "closed until it is granted: a new table is not exposed by accident");

    await asOwner();
    await applyGrants(client, role);
    await asApp();
    assert.equal(await attempt("INSERT INTO later VALUES (1, 'a')"), "ok");
    assert.equal(await attempt("UPDATE later SET note = 'b'"), "ok");
    assert.equal(await attempt("DELETE FROM later"), "ok");
    assert.equal(await attempt("DROP TABLE later"), INSUFFICIENT);
    assert.equal(await attempt("SELECT * FROM schema_migrations"), INSUFFICIENT);
    assert.equal(await attempt("DELETE FROM admin_audit_log"), INSUFFICIENT);
  });

  it("takes back what was given too much, and can be run again and again", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await client.query(`GRANT TRUNCATE, TRIGGER, REFERENCES ON users TO ${role}`);
    await client.query(`GRANT UPDATE, DELETE ON admin_audit_log TO ${role}`);
    await client.query(`GRANT ALL ON schema_migrations TO ${role}`);
    await client.query(`GRANT CREATE ON SCHEMA ${schemaName} TO ${role}`);
    await applyGrants(client, role);
    const second = await applyGrants(client, role);
    assert.equal(second.schema.startsWith("qtest_"), true);

    await asApp();
    assert.equal(await attempt("TRUNCATE users CASCADE"), INSUFFICIENT);
    assert.equal(await attempt("DELETE FROM admin_audit_log"), INSUFFICIENT);
    assert.equal(await attempt("SELECT 1 FROM schema_migrations"), INSUFFICIENT);
    assert.equal(await attempt("CREATE TABLE evil (x int)"), INSUFFICIENT);
    assert.equal(await attempt("SELECT count(*) FROM users"), "ok");
  });

  it("is seen for what it is by the check: nothing to report for the role, a list for the owner", async (t) => {
    if (!allowed) return t.skip(NO_ROLES);
    await asApp();
    const facts = await inspectRole(client);
    assert.equal(facts.user, role);
    assert.deepEqual(roleProblems(facts), []);

    await asOwner();
    const owner = await inspectRole(client);
    const problems = roleProblems(owner);
    assert.notEqual(owner.user, role);
    assert.ok(owner.ownedTables > 0 && owner.canChangeMigrations && owner.canCreateInSchema);
    assert.ok(problems.length >= 3, problems.join(" | "));
  });
});
