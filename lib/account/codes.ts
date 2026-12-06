import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import type { Db } from "../admin/store.ts";
import { authSecret } from "./config.ts";

/**
 * The 6-digit codes sent by e-mail (confirm an address, reset a password). Same rules as DocDoc.
 *
 * A 6-digit code has only a million values, so what protects it is its limits, not its luck: valid
 * 10 minutes, 5 tries in all (counted in the database before the comparison, so simultaneous tries
 * cannot get past the limit), usable once, one live code per person and purpose, at most one new
 * code a minute and five an hour. It is stored as an HMAC with the server's key: a copy of the
 * table does not give the codes away.
 */

export type CodePurpose = "email_verification" | "password_reset";

export const CODE_LENGTH = 6;
export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
export const CODE_RESEND_SECONDS = 60;
export const CODE_MAX_PER_HOUR = 5;

function keyed(userId: string, purpose: CodePurpose, code: string): string {
  const secret = authSecret();
  if (secret === null) throw new Error("AUTH_SECRET is missing or too short.");
  return createHmac("sha256", secret).update(`otp:${purpose}:${userId}:${code}`).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export type IssueResult = { issued: true; code: string } | { issued: false; reason: "cooldown" | "hourly_limit" };

/**
 * A new code, which cancels the earlier ones. Declines (without an error) when the last one is too
 * recent or too many were sent: the caller answers the same thing whatever happens.
 */
export async function issueCode(db: Db, userId: string, purpose: CodePurpose): Promise<IssueResult> {
  const recent = await db.query<{ last_age: number | null; sent: string }>(
    `SELECT EXTRACT(EPOCH FROM (now() - max(created_at)))::float AS last_age,
            count(*) FILTER (WHERE created_at > now() - interval '1 hour') AS sent
     FROM user_codes WHERE user_id = $1 AND purpose = $2`,
    [userId, purpose],
  );
  const { last_age: lastAge, sent } = recent.rows[0];
  if (lastAge !== null && lastAge < CODE_RESEND_SECONDS) return { issued: false, reason: "cooldown" };
  if (Number(sent) >= CODE_MAX_PER_HOUR) return { issued: false, reason: "hourly_limit" };

  await db.query("UPDATE user_codes SET consumed_at = now() WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL", [userId, purpose]);
  const code = String(randomInt(0, 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, "0");
  await db.query(
    "INSERT INTO user_codes (user_id, purpose, code_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(mins => $4))",
    [userId, purpose, keyed(userId, purpose, code), CODE_TTL_MINUTES],
  );
  return { issued: true, code };
}

/**
 * Checks a code and uses it up if it is right. False in every other case (no code, expired, too
 * many tries, wrong) without saying which.
 */
export async function verifyAndConsumeCode(db: Db, userId: string, purpose: CodePurpose, code: string): Promise<boolean> {
  const active = await db.query<{ id: string; code_hash: string }>(
    `SELECT id, code_hash FROM user_codes
     WHERE user_id = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [userId, purpose],
  );
  const row = active.rows[0];
  if (!row) return false;

  // The try is counted BEFORE the comparison, by a conditional write: two simultaneous requests cannot both pass the limit.
  const counted = await db.query("UPDATE user_codes SET attempts = attempts + 1 WHERE id = $1 AND consumed_at IS NULL AND attempts < $2", [row.id, CODE_MAX_ATTEMPTS]);
  if ((counted.rowCount ?? 0) === 0) return false;

  if (!sameHash(row.code_hash, keyed(userId, purpose, code))) return false;

  // Once only: just the first request to get here uses the code up.
  const consumed = await db.query("UPDATE user_codes SET consumed_at = now() WHERE id = $1 AND consumed_at IS NULL", [row.id]);
  return consumed.rowCount === 1;
}

/** For an unknown address: spends about the time of a real check, without touching the database. */
export function spendCodeCheckTime(purpose: CodePurpose, code: string): void {
  const unknown = "00000000-0000-0000-0000-000000000000";
  sameHash(keyed(unknown, purpose, "000000"), keyed(unknown, purpose, code));
}
