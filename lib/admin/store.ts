import { hasControlCharacter } from "../db/fields.ts";
import { isSealed, loadKeys, needsResealing, open, requireKey, seal, VaultError, type Keys } from "../security/vault.ts";
import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";

/**
 * Everything the back office stores about who may sign in: accounts, sessions, the audit trail.
 * Each function takes the database as an argument, so tests can hand it a throw-away schema.
 */

export type Db = Pick<Pool, "query">;

/** A session ends 12 hours after sign-in whatever happens, or after 2 hours without a request. */
export const SESSION_ABSOLUTE_SECONDS = 12 * 60 * 60;
export const SESSION_IDLE_SECONDS = 2 * 60 * 60;
/** Ten wrong attempts in a row lock the account for 15 minutes; the count then starts again. */
export const MAX_FAILED_LOGINS = 10;
export const LOCK_SECONDS = 15 * 60;

export interface AdminIdentity {
  id: number;
  email: string;
}

export interface AdminAccount extends AdminIdentity {
  passwordHash: string;
  /** The two-factor secret, opened. Null when the account has none, and also when it could not be opened: see `totpProblem`. */
  totpSecret: string | null;
  /**
   * Set when the account has a two-factor secret that this server cannot open (no key, the wrong key, a damaged value).
   * It is not "no second factor": signing in must be refused, never fall back to the password alone.
   */
  totpProblem: VaultError | null;
  totpLastStep: number | null;
  locked: boolean;
  disabled: boolean;
}

let schemaKnownReady = false;

/**
 * Whether migration 005 has been run, i.e. the three admin tables exist. Asked before anything
 * touches them, so that opening /admin on a database that was not migrated yet says what to do
 * instead of failing with a raw "relation does not exist". Only a yes is remembered: a no is
 * asked again, because the answer changes the moment someone runs `npm run db:migrate`.
 */
export async function adminSchemaReady(db: Db): Promise<boolean> {
  if (schemaKnownReady) return true;
  const result = await db.query<{ ok: boolean }>(
    `SELECT to_regclass('admin_users') IS NOT NULL
        AND to_regclass('admin_sessions') IS NOT NULL
        AND to_regclass('admin_audit_log') IS NOT NULL AS ok`,
  );
  schemaKnownReady = result.rows[0].ok;
  return schemaKnownReady;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Deliberately loose: it only has to catch typos. The account exists because someone created it on the server. */
export function looksLikeEmail(email: string): boolean {
  return email.length <= 254 && !hasControlCharacter(email) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  totp_secret: string | null;
  totp_last_step: string | null;
  locked: boolean;
  disabled: boolean;
}

/** What the two-factor secret is sealed for: with the row's address, so it cannot be copied into another account. */
const TOTP_PURPOSE = "admin-totp";

function openTotpSecret(stored: string | null, email: string): { secret: string | null; problem: VaultError | null } {
  if (stored === null) return { secret: null, problem: null };
  // A secret from before sealing existed is read as it is; `npm run admin -- encrypt-secrets` seals it.
  if (!isSealed(stored)) return { secret: stored, problem: null };
  try {
    return { secret: open(stored, TOTP_PURPOSE, email, loadKeys()), problem: null };
  } catch (error) {
    if (error instanceof VaultError) return { secret: null, problem: error };
    throw error;
  }
}

function mapAccount(row: AccountRow): AdminAccount {
  const totp = openTotpSecret(row.totp_secret, row.email);
  return {
    id: Number(row.id),
    email: row.email,
    passwordHash: row.password_hash,
    totpSecret: totp.secret,
    totpProblem: totp.problem,
    totpLastStep: row.totp_last_step === null ? null : Number(row.totp_last_step),
    locked: row.locked,
    disabled: row.disabled,
  };
}

const ACCOUNT_COLUMNS = `id, email, password_hash, totp_secret, totp_last_step,
  (locked_until IS NOT NULL AND locked_until > now()) AS locked, (disabled_at IS NOT NULL) AS disabled`;

export async function createAdminAccount(
  db: Db,
  { email, passwordHash, totpSecret }: { email: string; passwordHash: string; totpSecret: string | null },
): Promise<AdminIdentity> {
  const address = normalizeEmail(email);
  const result = await db.query<{ id: string; email: string }>(
    "INSERT INTO admin_users (email, password_hash, totp_secret) VALUES ($1, $2, $3) RETURNING id, email",
    [address, passwordHash, totpSecret === null ? null : seal(totpSecret, TOTP_PURPOSE, address, loadKeys())],
  );
  return { id: Number(result.rows[0].id), email: result.rows[0].email };
}

export async function findAccountByEmail(db: Db, email: string): Promise<AdminAccount | null> {
  if (hasControlCharacter(email)) return null;
  const result = await db.query<AccountRow>(`SELECT ${ACCOUNT_COLUMNS} FROM admin_users WHERE email = $1`, [normalizeEmail(email)]);
  return result.rows[0] ? mapAccount(result.rows[0]) : null;
}

export interface AccountSummary extends AdminIdentity {
  totp: boolean;
  /** The two-factor secret is sealed (encrypted) in the database; false for none, and for one still in the clear. */
  totpSealed: boolean;
  disabled: boolean;
  lastLoginAt: Date | null;
}

export async function listAccounts(db: Db): Promise<AccountSummary[]> {
  const result = await db.query<{ id: string; email: string; totp: boolean; sealed: boolean; disabled: boolean; last_login_at: Date | null }>(
    `SELECT id, email, (totp_secret IS NOT NULL) AS totp, COALESCE(left(totp_secret, 7) = 'enc:v1:', false) AS sealed,
            (disabled_at IS NOT NULL) AS disabled, last_login_at
     FROM admin_users ORDER BY id`,
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    email: row.email,
    totp: row.totp,
    totpSealed: row.sealed,
    disabled: row.disabled,
    lastLoginAt: row.last_login_at,
  }));
}

export interface ResealReport {
  /** Were in the clear, now sealed. */
  sealed: number;
  /** Were sealed with another key, now sealed with the current one. */
  resealed: number;
  /** Already sealed with the current key. */
  unchanged: number;
  /** Could not be opened with the keys the server has: left as they are. */
  unreadable: string[];
}

/**
 * Seals every two-factor secret that is still in the clear, and seals again those sealed with a key that is no
 * longer the current one (after a rotation). Safe to run again: what is already done is left alone. Needs the
 * current key; a secret that cannot be opened is reported and not touched.
 */
export async function sealStoredSecrets(db: Db, keys: Keys = loadKeys()): Promise<ResealReport> {
  const report: ResealReport = { sealed: 0, resealed: 0, unchanged: 0, unreadable: [] };
  requireKey(keys);
  const rows = await db.query<{ id: string; email: string; totp_secret: string }>("SELECT id, email, totp_secret FROM admin_users WHERE totp_secret IS NOT NULL ORDER BY id");
  for (const row of rows.rows) {
    if (!needsResealing(row.totp_secret, keys)) {
      report.unchanged++;
      continue;
    }
    let secret: string;
    try {
      secret = open(row.totp_secret, TOTP_PURPOSE, row.email, keys);
    } catch (error) {
      if (!(error instanceof VaultError)) throw error;
      report.unreadable.push(row.email);
      continue;
    }
    // Only if nobody changed it meanwhile (a new 2FA enrolment): then it is already sealed with the current key.
    const updated = await db.query("UPDATE admin_users SET totp_secret = $3 WHERE id = $1 AND totp_secret = $2", [
      row.id,
      row.totp_secret,
      seal(secret, TOTP_PURPOSE, row.email, keys),
    ]);
    if ((updated.rowCount ?? 0) === 0) report.unchanged++;
    else if (isSealed(row.totp_secret)) report.resealed++;
    else report.sealed++;
  }
  return report;
}

/** A new password signs the account out everywhere and clears any lock: the old password may have leaked. */
export async function setPassword(db: Db, id: number, passwordHash: string): Promise<void> {
  await db.query("UPDATE admin_users SET password_hash = $2, failed_logins = 0, locked_until = NULL WHERE id = $1", [id, passwordHash]);
  await closeAllSessions(db, id);
}

export async function setTotpSecret(db: Db, id: number, secret: string | null): Promise<void> {
  let stored: string | null = null;
  if (secret !== null) {
    // Sealed for the row it goes in: its address is part of what is authenticated.
    const row = await db.query<{ email: string }>("SELECT email FROM admin_users WHERE id = $1", [id]);
    if (row.rows[0] === undefined) return;
    stored = seal(secret, TOTP_PURPOSE, row.rows[0].email, loadKeys());
  }
  await db.query("UPDATE admin_users SET totp_secret = $2, totp_last_step = NULL WHERE id = $1", [id, stored]);
  await closeAllSessions(db, id);
}

export async function setDisabled(db: Db, id: number, disabled: boolean): Promise<void> {
  await db.query("UPDATE admin_users SET disabled_at = CASE WHEN $2::boolean THEN now() ELSE NULL END WHERE id = $1", [id, disabled]);
  if (disabled) await closeAllSessions(db, id);
}

export async function registerFailure(db: Db, id: number): Promise<void> {
  await db.query(
    `UPDATE admin_users SET
       locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + make_interval(secs => $3) ELSE locked_until END,
       failed_logins = CASE WHEN failed_logins + 1 >= $2 THEN 0 ELSE failed_logins + 1 END
     WHERE id = $1`,
    [id, MAX_FAILED_LOGINS, LOCK_SECONDS],
  );
}

export async function registerSuccess(db: Db, id: number, totpStep: number | null): Promise<void> {
  await db.query(
    `UPDATE admin_users SET failed_logins = 0, locked_until = NULL, last_login_at = now(),
       totp_last_step = COALESCE($2::bigint, totp_last_step)
     WHERE id = $1`,
    [id, totpStep],
  );
}

export async function openSession(db: Db, adminId: number): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const result = await db.query<{ expires_at: Date }>(
    `INSERT INTO admin_sessions (token_hash, admin_id, expires_at)
     VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING expires_at`,
    [hashToken(token), adminId, SESSION_ABSOLUTE_SECONDS],
  );
  return { token, expiresAt: result.rows[0].expires_at };
}

/**
 * Who a cookie belongs to, or null. One statement both checks and refreshes the session: it must be
 * unexpired, seen within the idle limit, and belong to an account that is not disabled.
 */
export async function resolveSession(db: Db, token: string): Promise<AdminIdentity | null> {
  if (token.length < 16 || token.length > 200) return null;
  const result = await db.query<{ id: string; email: string }>(
    `UPDATE admin_sessions s SET last_seen_at = now()
     FROM admin_users u
     WHERE s.token_hash = $1 AND u.id = s.admin_id AND u.disabled_at IS NULL
       AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(secs => $2)
     RETURNING u.id, u.email`,
    [hashToken(token), SESSION_IDLE_SECONDS],
  );
  return result.rows[0] ? { id: Number(result.rows[0].id), email: result.rows[0].email } : null;
}

export async function closeSession(db: Db, token: string): Promise<void> {
  await db.query("DELETE FROM admin_sessions WHERE token_hash = $1", [hashToken(token)]);
}

export async function closeAllSessions(db: Db, adminId: number): Promise<number> {
  const result = await db.query("DELETE FROM admin_sessions WHERE admin_id = $1", [adminId]);
  return result.rowCount ?? 0;
}

/** Expired and idle sessions are useless; clearing them at each sign-in keeps the table tiny without a scheduled job. */
export async function purgeSessions(db: Db): Promise<void> {
  await db.query(
    "DELETE FROM admin_sessions WHERE expires_at <= now() OR last_seen_at <= now() - make_interval(secs => $1)",
    [SESSION_IDLE_SECONDS],
  );
}

export async function recordAudit(
  db: Db,
  { adminEmail, action, target, detail }: { adminEmail: string | null; action: string; target?: string; detail?: Record<string, unknown> },
): Promise<void> {
  await db.query("INSERT INTO admin_audit_log (admin_email, action, target, detail) VALUES ($1, $2, $3, $4::jsonb)", [
    adminEmail,
    action,
    target ?? null,
    JSON.stringify(detail ?? {}),
  ]);
}
