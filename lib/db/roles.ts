import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import type { Pool, PoolClient } from "pg";

/**
 * Two database roles, so that a flaw in the application cannot change the database itself.
 *
 * - **The owner** creates and changes tables. It is only used by `npm run db:migrate` and `npm run db:roles`,
 *   through `MIGRATION_DATABASE_URL`, which the running site never needs.
 * - **The application role** (`quotes_app` unless `APP_DB_ROLE` says otherwise) is `DATABASE_URL`. It can read and write
 *   rows and nothing else: no creating, altering, dropping or truncating a table, no registry of migrations, and it can only
 *   add to the audit trail and to the statistics, never edit or erase them. So an injection, or a bug that runs the wrong
 *   statement, can damage rows at worst, never the structure, and cannot cover its tracks.
 *
 * Everything here takes the connection as an argument: the tests run it inside a transaction that is rolled back,
 * so no role is left behind in the cluster.
 */

type Db = Pick<Pool, "query"> | PoolClient;

export const DEFAULT_APP_ROLE = "quotes_app";

/** Tables only the owner touches: the application has no business with the record of migrations. */
const OWNER_ONLY = ["schema_migrations"];
/** Tables the application only adds to and reads: nothing it runs can edit or erase what they hold. */
export const APPEND_ONLY = ["admin_audit_log", "visual_events"];

// ---------------------------------------------------------------------------------------------
// Names and quoting. CREATE ROLE and GRANT take no parameters, so what goes into them is checked or quoted here.

const ROLE_NAME = /^[a-z_][a-z0-9_]{0,62}$/;

export function validRoleName(name: string): boolean {
  return ROLE_NAME.test(name);
}

/** The application role's name: `APP_DB_ROLE` or `quotes_app`. Anything that is not a plain lowercase name is refused. */
export function appRoleName(env: Record<string, string | undefined> = process.env): string {
  const name = env.APP_DB_ROLE?.trim() || DEFAULT_APP_ROLE;
  if (!validRoleName(name)) throw new Error("APP_DB_ROLE doit être un nom simple : minuscules, chiffres et _, 63 caractères au plus, sans commencer par un chiffre.");
  return name;
}

export function quoteIdentifier(name: string): string {
  if (name.includes("\0")) throw new Error("A name cannot contain a NUL byte.");
  return `"${name.replaceAll('"', '""')}"`;
}

/** A text literal, as the driver's own `escapeLiteral` writes it (an `E` string when there is a backslash). */
export function quoteLiteral(value: string): string {
  if (value.includes("\0")) throw new Error("A text cannot contain a NUL byte.");
  const escaped = value.replaceAll("'", "''").replaceAll("\\", "\\\\");
  return `${value.includes("\\") ? " E" : ""}'${escaped}'`;
}

// ---------------------------------------------------------------------------------------------
// The password. PostgreSQL would hash a plain one itself, but the plain text would first travel in the statement, where a
// server that logs DDL (`log_statement`) or `pg_stat_statements` would keep it. So the SCRAM-SHA-256 verifier is made here and
// only it is sent: the server stores exactly that, and the password itself never leaves this process except in the URL printed once.

export function newPassword(): string {
  return randomBytes(32).toString("base64url");
}

/** The SCRAM-SHA-256 verifier PostgreSQL stores in `pg_authid.rolpassword` (RFC 5802, as PostgreSQL writes it). */
export function scramVerifier(password: string, salt: Buffer = randomBytes(16), iterations = 4096): string {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/** The URL the application will connect with: the template's host, port, database and options, the role's name and password. */
export function connectionUrlFor(template: string, role: string, password: string): string {
  const url = new URL(template);
  url.username = role;
  url.password = password;
  return url.toString();
}

// ---------------------------------------------------------------------------------------------
// Making the role

export async function roleExists(db: Db, role: string): Promise<boolean> {
  return ((await db.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role])).rowCount ?? 0) > 0;
}

const LIMITS = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS";

/** Creates the role with a password and no power over anything but connecting; `applyGrants` gives it its rows. */
export async function createRole(db: Db, role: string, password: string): Promise<void> {
  if (!validRoleName(role)) throw new Error("Invalid role name.");
  await db.query(`CREATE ROLE ${quoteIdentifier(role)} ${LIMITS} PASSWORD ${quoteLiteral(scramVerifier(password))}`);
}

/**
 * A new password for an existing role, and nothing else. Naming SUPERUSER, REPLICATION, BYPASSRLS or CREATEDB in an ALTER
 * ROLE, even to switch it off, is refused to an owner that is not a superuser and only holds CREATEROLE (the usual setup:
 * `permission denied to alter role`), whereas CREATE ROLE with all of them switched off is allowed. The limits are therefore
 * set when the role is created, and checked afterwards from the database's own answer (`inspectRole`) instead of asserted again.
 */
export async function setRolePassword(db: Db, role: string, password: string): Promise<void> {
  if (!validRoleName(role)) throw new Error("Invalid role name.");
  await db.query(`ALTER ROLE ${quoteIdentifier(role)} PASSWORD ${quoteLiteral(scramVerifier(password))}`);
}

export interface GrantReport {
  schema: string;
  /** The schema let everybody create objects in it (PostgreSQL 14 and earlier did, for `public`): that was withdrawn. */
  withdrewPublicCreate: boolean;
}

/**
 * Gives the role exactly what the application needs, in the current schema, starting from nothing so that anything
 * granted earlier (or too much) is removed: read and write rows of every table, use the sequences; not the record of
 * migrations at all; only reading and adding to the audit trail and the statistics. Runs the same way each time, and is
 * run again by `db:migrate` so that a table created by a migration is reachable and a new rule still applies.
 * Must run as the tables' owner (or a superuser), and is best run inside one transaction.
 */
export async function applyGrants(db: Db, role: string): Promise<GrantReport> {
  if (!validRoleName(role)) throw new Error("Invalid role name.");
  const where = (await db.query<{ schema: string; database: string }>("SELECT current_schema() AS schema, current_database() AS database")).rows[0];
  const tables = new Set((await db.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()")).rows.map((row) => row.tablename));
  const to = quoteIdentifier(role);
  const schema = quoteIdentifier(where.schema);
  const statements = [
    `GRANT CONNECT ON DATABASE ${quoteIdentifier(where.database)} TO ${to}`,
    `GRANT USAGE ON SCHEMA ${schema} TO ${to}`,
    `REVOKE CREATE ON SCHEMA ${schema} FROM ${to}`,
    `REVOKE ALL ON ALL TABLES IN SCHEMA ${schema} FROM ${to}`,
    `REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${schema} FROM ${to}`,
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${schema} TO ${to}`,
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${schema} TO ${to}`,
    ...OWNER_ONLY.filter((name) => tables.has(name)).map((name) => `REVOKE ALL ON ${schema}.${quoteIdentifier(name)} FROM ${to}`),
    ...APPEND_ONLY.filter((name) => tables.has(name)).map((name) => `REVOKE UPDATE, DELETE ON ${schema}.${quoteIdentifier(name)} FROM ${to}`),
  ];
  for (const statement of statements) await db.query(statement);

  // A privilege given to everybody (PUBLIC) cannot be taken from one role: if the role can still create here, that is why.
  let withdrewPublicCreate = false;
  const canCreate = await db.query<{ ok: boolean }>("SELECT has_schema_privilege($1, current_schema(), 'CREATE') AS ok", [role]);
  if (canCreate.rows[0].ok) {
    await db.query(`REVOKE CREATE ON SCHEMA ${schema} FROM PUBLIC`);
    withdrewPublicCreate = true;
  }
  return { schema: where.schema, withdrewPublicCreate };
}

/** `applyGrants` in a transaction of its own, for the scripts. */
export async function grantAll(pool: Pool, role: string): Promise<GrantReport> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const report = await applyGrants(client, role);
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------------------------
// Looking at what a connection can do

export interface RoleFacts {
  user: string;
  superuser: boolean;
  createRole: boolean;
  createDb: boolean;
  replication: boolean;
  bypassRls: boolean;
  canCreateInSchema: boolean;
  ownedTables: number;
  canChangeMigrations: boolean;
  /** Tables meant to only be added to that this connection can edit or erase. */
  canEditAppendOnly: string[];
}

/** What the connection's own role can do, asked of the database: it is the answer that counts, not the configuration. */
export async function inspectRole(db: Db): Promise<RoleFacts> {
  const result = await db.query<{
    name: string;
    superuser: boolean;
    create_role: boolean;
    create_db: boolean;
    replication: boolean;
    bypass_rls: boolean;
    can_create: boolean;
    owned: number;
    migrations: boolean | null;
    editable: string[];
  }>(
    `SELECT current_user::text AS name, r.rolsuper AS superuser, r.rolcreaterole AS create_role, r.rolcreatedb AS create_db,
            r.rolreplication AS replication, r.rolbypassrls AS bypass_rls,
            has_schema_privilege(current_user, current_schema(), 'CREATE') AS can_create,
            (SELECT count(*) FROM pg_tables WHERE schemaname = current_schema() AND tableowner = current_user)::int AS owned,
            has_table_privilege(current_user, to_regclass('schema_migrations'), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') AS migrations,
            (SELECT COALESCE(array_agg(t), '{}') FROM unnest($1::text[]) AS t
              WHERE to_regclass(t) IS NOT NULL AND has_table_privilege(current_user, to_regclass(t), 'UPDATE, DELETE, TRUNCATE')) AS editable
       FROM pg_roles r WHERE r.rolname = current_user`,
    [APPEND_ONLY],
  );
  const row = result.rows[0];
  return {
    user: row.name,
    superuser: row.superuser,
    createRole: row.create_role,
    createDb: row.create_db,
    replication: row.replication,
    bypassRls: row.bypass_rls,
    canCreateInSchema: row.can_create,
    ownedTables: row.owned,
    canChangeMigrations: row.migrations === true,
    canEditAppendOnly: row.editable,
  };
}

/** In words, what is wrong with a connection that should be the application's: empty when nothing is. */
export function roleProblems(facts: RoleFacts): string[] {
  const problems: string[] = [];
  if (facts.superuser) problems.push(`« ${facts.user} » est super-utilisateur : il passe outre toutes les protections de PostgreSQL.`);
  if (facts.createRole) problems.push(`« ${facts.user} » peut créer des rôles.`);
  if (facts.createDb) problems.push(`« ${facts.user} » peut créer des bases de données.`);
  if (facts.replication) problems.push(`« ${facts.user} » peut répliquer la base (droit de réplication).`);
  if (facts.bypassRls) problems.push(`« ${facts.user} » ignore les règles de sécurité par ligne.`);
  if (facts.ownedTables > 0) problems.push(`« ${facts.user} » possède ${facts.ownedTables} table(s) : il peut les modifier, les vider ou les supprimer.`);
  if (facts.canCreateInSchema) problems.push(`« ${facts.user} » peut créer des objets dans le schéma de l'application.`);
  if (facts.canChangeMigrations) problems.push(`« ${facts.user} » peut modifier le registre des migrations.`);
  if (facts.canEditAppendOnly.length > 0) problems.push(`« ${facts.user} » peut modifier ou effacer ${facts.canEditAppendOnly.join(", ")}, qui ne devraient que recevoir des ajouts.`);
  return problems;
}
