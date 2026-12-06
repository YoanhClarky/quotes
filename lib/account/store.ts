import { hashToken, newToken, type Db } from "../admin/store.ts";
import { hasControlCharacter } from "../db/fields.ts";
import type { Locale } from "../i18n/config.ts";
import { SESSION_ABSOLUTE_SECONDS, SESSION_IDLE_SECONDS } from "./config.ts";

/**
 * What the visitor accounts keep: people, their sessions. Functions over a database handle, like
 * lib/admin/store.ts, so each is tested against a throw-away schema.
 */

export interface UserAccount {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  locale: Locale;
  emailVerified: boolean;
  failedLogins: number;
  /** In force right now. */
  locked: boolean;
  secondsLocked: number;
  disabled: boolean;
}

/** Who a session belongs to: what pages need, never the hash. */
export interface UserIdentity {
  id: string;
  email: string;
  displayName: string;
  locale: Locale;
  emailVerified: boolean;
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  locale: Locale;
  verified: boolean;
  failed_logins: number;
  seconds_locked: number;
  disabled: boolean;
}

const USER_COLUMNS = `id, email, display_name, password_hash, locale, (email_verified_at IS NOT NULL) AS verified, failed_logins,
  GREATEST(0, CEIL(EXTRACT(EPOCH FROM (COALESCE(locked_until, now()) - now()))))::int AS seconds_locked, (disabled_at IS NOT NULL) AS disabled`;

function mapUser(row: UserRow): UserAccount {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    locale: row.locale,
    emailVerified: row.verified,
    failedLogins: row.failed_logins,
    locked: row.seconds_locked > 0,
    secondsLocked: row.seconds_locked,
    disabled: row.disabled,
  };
}

export async function createUser(
  db: Db,
  input: { email: string; displayName: string; passwordHash: string; locale: Locale },
): Promise<{ id: string } | null> {
  try {
    const result = await db.query<{ id: string }>("INSERT INTO users (email, display_name, password_hash, locale) VALUES ($1, $2, $3, $4) RETURNING id", [
      input.email,
      input.displayName,
      input.passwordHash,
      input.locale,
    ]);
    return { id: result.rows[0].id };
  } catch (error) {
    // Two sign-ups with one address at the same moment: the other one won.
    if (typeof error === "object" && error !== null && (error as { code?: string }).code === "23505") return null;
    throw error;
  }
}

export async function findUserByEmail(db: Db, email: string): Promise<UserAccount | null> {
  if (hasControlCharacter(email)) return null;
  const result = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE email = $1`, [email]);
  return result.rows[0] ? mapUser(result.rows[0]) : null;
}

export async function findUserById(db: Db, id: string): Promise<UserAccount | null> {
  const result = await db.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return result.rows[0] ? mapUser(result.rows[0]) : null;
}

export async function markEmailVerified(db: Db, id: string): Promise<void> {
  await db.query("UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1", [id]);
}

export async function setDisplayName(db: Db, id: string, displayName: string): Promise<void> {
  await db.query("UPDATE users SET display_name = $2 WHERE id = $1", [id, displayName]);
}

/** A new password ends every session except the one named (a person changing it keeps their own) and clears any lock. */
export async function setPassword(db: Db, id: string, passwordHash: string, keepToken?: string): Promise<void> {
  await db.query("UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL WHERE id = $1", [id, passwordHash]);
  await closeAllSessions(db, id, keepToken);
}

/**
 * After five wrong passwords in a row the account is locked for a minute, then two, four... up to
 * thirty. The count stays until a success, so the wait keeps growing for somebody who keeps trying.
 */
export async function registerFailure(db: Db, id: string): Promise<void> {
  await db.query(
    `UPDATE users SET failed_logins = failed_logins + 1,
       locked_until = CASE WHEN failed_logins + 1 >= 5
         THEN now() + make_interval(secs => LEAST(1800, 60 * power(2, failed_logins + 1 - 5))) ELSE locked_until END
     WHERE id = $1`,
    [id],
  );
}

export async function registerSuccess(db: Db, id: string): Promise<void> {
  await db.query("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = $1", [id]);
}

export async function deleteUser(db: Db, id: string): Promise<void> {
  // Sessions, codes, collections and creations go with the person (ON DELETE CASCADE).
  await db.query("DELETE FROM users WHERE id = $1", [id]);
}

export async function openSession(db: Db, userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = newToken();
  const result = await db.query<{ expires_at: Date }>(
    `INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3)) RETURNING expires_at`,
    [hashToken(token), userId, SESSION_ABSOLUTE_SECONDS],
  );
  return { token, expiresAt: result.rows[0].expires_at };
}

/** Who a cookie belongs to, or null. One statement checks and refreshes: unexpired, seen recently, account not disabled. */
export async function resolveSession(db: Db, token: string): Promise<UserIdentity | null> {
  if (token.length < 16 || token.length > 200) return null;
  const result = await db.query<{ id: string; email: string; display_name: string; locale: Locale; verified: boolean }>(
    `UPDATE user_sessions s SET last_seen_at = now()
     FROM users u
     WHERE s.token_hash = $1 AND u.id = s.user_id AND u.disabled_at IS NULL
       AND s.expires_at > now() AND s.last_seen_at > now() - make_interval(secs => $2)
     RETURNING u.id, u.email, u.display_name, u.locale, (u.email_verified_at IS NOT NULL) AS verified`,
    [hashToken(token), SESSION_IDLE_SECONDS],
  );
  const row = result.rows[0];
  return row ? { id: row.id, email: row.email, displayName: row.display_name, locale: row.locale, emailVerified: row.verified } : null;
}

export async function closeSession(db: Db, token: string): Promise<void> {
  await db.query("DELETE FROM user_sessions WHERE token_hash = $1", [hashToken(token)]);
}

/** Ends every session of a person, except the one named (its token). Returns how many were ended. */
export async function closeAllSessions(db: Db, userId: string, exceptToken?: string): Promise<number> {
  const result = exceptToken
    ? await db.query("DELETE FROM user_sessions WHERE user_id = $1 AND token_hash <> $2", [userId, hashToken(exceptToken)])
    : await db.query("DELETE FROM user_sessions WHERE user_id = $1", [userId]);
  return result.rowCount ?? 0;
}

export async function purgeSessions(db: Db): Promise<void> {
  await db.query("DELETE FROM user_sessions WHERE expires_at <= now() OR last_seen_at <= now() - make_interval(secs => $1)", [SESSION_IDLE_SECONDS]);
}

/** Expired and spent codes are of no use to anyone: cleared along with the sessions. */
export async function purgeCodes(db: Db): Promise<void> {
  await db.query("DELETE FROM user_codes WHERE expires_at < now() - interval '1 day'");
}

/** True once migration 006 has been run (the tables exist). Only a yes is remembered. */
let schemaKnownReady = false;
export async function accountSchemaReady(db: Db): Promise<boolean> {
  if (schemaKnownReady) return true;
  const result = await db.query<{ ok: boolean }>(
    `SELECT to_regclass('users') IS NOT NULL AND to_regclass('user_sessions') IS NOT NULL AND to_regclass('user_codes') IS NOT NULL
        AND to_regclass('creations') IS NOT NULL AND to_regclass('collections') IS NOT NULL AS ok`,
  );
  schemaKnownReady = result.rows[0].ok;
  return schemaKnownReady;
}
