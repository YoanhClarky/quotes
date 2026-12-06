import { hashPassword, MAX_PASSWORD_LENGTH, PasswordBusyError, passwordIssue, verifyPassword, type PasswordIssue } from "../admin/password.ts";
import { looksLikeEmail, normalizeEmail, type Db } from "../admin/store.ts";
import type { Locale } from "../i18n/config.ts";
import { CODE_TTL_MINUTES, issueCode, spendCodeCheckTime, verifyAndConsumeCode, type CodePurpose } from "./codes.ts";
import { changedEmail, codeEmail, existsEmail } from "./emails.ts";
import { lockSecondsFor, unknownAddressFailures } from "./limits.ts";
import { deliver, type OutgoingEmail } from "./mailer.ts";
import {
  closeAllSessions,
  createUser,
  deleteUser,
  findUserByEmail,
  findUserById,
  markEmailVerified,
  openSession,
  purgeCodes,
  purgeSessions,
  registerFailure,
  registerSuccess,
  setDisplayName,
  setPassword,
  type UserAccount,
} from "./store.ts";

/**
 * The rules of the visitor accounts. It knows nothing about HTTP: it takes data that has already
 * been read from a request and answers with codes (never sentences), which the pages turn into text
 * in the language of the visitor.
 *
 * Two principles run through it, taken from DocDoc:
 *  - never say whether an e-mail address has an account: same answers, and as far as possible the
 *    same time (the password is always hashed, mail is sent without being waited for);
 *  - nothing that opens access (a code, a session) lives long or works twice.
 */

export interface AccountDeps {
  db: Db;
  /** How a message leaves. Tests give their own; otherwise the configured transport. */
  send?: (message: OutgoingEmail) => Promise<boolean>;
  now?: () => number;
}

const pendingMail = new Set<Promise<unknown>>();

/**
 * Mail goes out without the answer waiting for the mail server: its slowness must not show which
 * addresses have an account. `flushMail` lets a test wait for it.
 */
function queueMail(deps: AccountDeps, build: () => Promise<OutgoingEmail>): void {
  const sending = build()
    .then((message) => (deps.send ?? deliver)(message))
    .catch(() => false)
    .finally(() => pendingMail.delete(sending));
  pendingMail.add(sending);
}

export async function flushMail(): Promise<void> {
  await Promise.all([...pendingMail]);
}

const nowMs = (deps: AccountDeps) => (deps.now ?? Date.now)();

// ---------------------------------------------------------------------------------------------
// What a person may type

/** A name as it is kept: spaces collapsed, control characters gone, 1 to 60 characters. Null when nothing is left. */
export function cleanName(value: string): string | null {
  const cleaned = value.replace(/\p{C}/gu, " ").replace(/\s+/g, " ").trim();
  const length = [...cleaned].length;
  return length >= 1 && length <= 60 ? cleaned : null;
}

export type { PasswordIssue };

// ---------------------------------------------------------------------------------------------
// Signing up and confirming the address

export type RegisterResult = { ok: true } | { ok: false; error: "email" | "name" | "busy" } | { ok: false; error: "password"; issue: PasswordIssue };

async function sendCode(deps: AccountDeps, user: UserAccount, purpose: CodePurpose, locale: Locale): Promise<void> {
  const issued = await issueCode(deps.db, user.id, purpose);
  if (!issued.issued) return;
  queueMail(deps, () =>
    codeEmail(purpose === "email_verification" ? "verification" : "reset", { locale, to: user.email, name: user.displayName, code: issued.code, minutes: CODE_TTL_MINUTES }),
  );
}

/**
 * Creates an account, or does nothing visible when the address already has one. The caller answers
 * the same thing either way: "if this address can be used, a code is on its way".
 */
export async function register(deps: AccountDeps, input: { email: string; password: string; name: string; locale: Locale }): Promise<RegisterResult> {
  const email = normalizeEmail(input.email);
  if (!looksLikeEmail(email)) return { ok: false, error: "email" };
  const name = cleanName(input.name);
  if (name === null) return { ok: false, error: "name" };
  // How strong the password is depends only on what was typed, never on whether the account exists: it can be said.
  const issue = passwordIssue(input.password, email);
  if (issue !== null) return { ok: false, error: "password", issue };

  let passwordHash: string;
  try {
    // Hashed in every case: without that, an address that has an account would answer faster than a new one.
    passwordHash = await hashPassword(input.password);
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, error: "busy" };
    throw error;
  }

  const existing = await findUserByEmail(deps.db, email);
  if (existing) {
    if (existing.emailVerified) queueMail(deps, () => existsEmail({ locale: existing.locale, to: existing.email, name: existing.displayName }));
    else await sendCode(deps, existing, "email_verification", input.locale);
    return { ok: true };
  }

  const created = await createUser(deps.db, { email, displayName: name, passwordHash, locale: input.locale });
  if (created === null) return { ok: true };
  const user = await findUserById(deps.db, created.id);
  if (user) await sendCode(deps, user, "email_verification", input.locale);
  return { ok: true };
}

export type VerifyResult = { ok: true } | { ok: false };

export async function verifyEmail(deps: AccountDeps, input: { email: string; code: string }): Promise<VerifyResult> {
  const email = normalizeEmail(input.email);
  const code = input.code.replace(/\s/g, "");
  const user = await findUserByEmail(deps.db, email);
  if (!user) {
    spendCodeCheckTime("email_verification", code);
    return { ok: false };
  }
  if (!(await verifyAndConsumeCode(deps.db, user.id, "email_verification", code))) return { ok: false };
  await markEmailVerified(deps.db, user.id);
  return { ok: true };
}

/** A new confirmation code (one a minute, five an hour). Never says whether the address exists. */
export async function resendVerification(deps: AccountDeps, input: { email: string; locale: Locale }): Promise<void> {
  const user = await findUserByEmail(deps.db, normalizeEmail(input.email));
  if (user && !user.emailVerified && !user.disabled) await sendCode(deps, user, "email_verification", input.locale);
}

// ---------------------------------------------------------------------------------------------
// Signing in

export type LoginResult =
  | { ok: true; token: string; expiresAt: Date; user: UserAccount }
  | { ok: false; error: "invalid" | "unverified" | "disabled" | "busy" }
  | { ok: false; error: "locked"; retryAfterSeconds: number };

/**
 * Signing in. "Unknown address" and "wrong password" are the same answer. After five wrong
 * passwords in a row the account is locked a minute, then two, four... up to thirty minutes, and an
 * address with no account is locked the same way, so the lock cannot be used to find out who exists.
 * Only once the password is right does it say why the sign-in is refused (unconfirmed, disabled).
 */
export async function login(deps: AccountDeps, input: { email: string; password: string; locale: Locale }): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  if (!looksLikeEmail(email) || input.password.length === 0 || input.password.length > MAX_PASSWORD_LENGTH) return { ok: false, error: "invalid" };

  const user = await findUserByEmail(deps.db, email);
  const tracker = unknownAddressFailures();
  const now = nowMs(deps);

  try {
    if (!user) {
      const locked = tracker.lockRemainingSeconds(email, now);
      if (locked > 0) return { ok: false, error: "locked", retryAfterSeconds: locked };
      await verifyPassword(input.password, null); // the same work as for a real account
      tracker.recordFailure(email, now);
      return { ok: false, error: "invalid" };
    }

    if (user.locked) return { ok: false, error: "locked", retryAfterSeconds: user.secondsLocked };
    if (!(await verifyPassword(input.password, user.passwordHash))) {
      await registerFailure(deps.db, user.id);
      return { ok: false, error: "invalid" };
    }
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, error: "busy" };
    throw error;
  }

  // The password is right: now it is safe to say why a sign-in is refused.
  if (user.disabled) return { ok: false, error: "disabled" };
  if (!user.emailVerified) {
    await sendCode(deps, user, "email_verification", input.locale);
    return { ok: false, error: "unverified" };
  }

  await registerSuccess(deps.db, user.id);
  // Old sessions and codes are of no use: cleared at each sign-in, so no scheduled job is needed.
  await purgeSessions(deps.db);
  await purgeCodes(deps.db);
  const session = await openSession(deps.db, user.id);
  return { ok: true, token: session.token, expiresAt: session.expiresAt, user };
}

// ---------------------------------------------------------------------------------------------
// Forgotten password

/** Sends a reset code if the address has an account. Says nothing either way. */
export async function forgotPassword(deps: AccountDeps, input: { email: string; locale: Locale }): Promise<void> {
  const user = await findUserByEmail(deps.db, normalizeEmail(input.email));
  if (user && !user.disabled) await sendCode(deps, user, "password_reset", input.locale);
}

export type ResetResult = { ok: true } | { ok: false; error: "code" | "busy" } | { ok: false; error: "password"; issue: PasswordIssue };

/**
 * Chooses a new password with the emailed code. Every session of the account ends, and the address
 * counts as confirmed (the code came to it).
 */
export async function resetPassword(deps: AccountDeps, input: { email: string; code: string; newPassword: string }): Promise<ResetResult> {
  const email = normalizeEmail(input.email);
  const code = input.code.replace(/\s/g, "");
  const issue = passwordIssue(input.newPassword, email);
  if (issue !== null) return { ok: false, error: "password", issue };

  const user = await findUserByEmail(deps.db, email);
  if (!user) {
    spendCodeCheckTime("password_reset", code);
    return { ok: false, error: "code" };
  }
  if (!(await verifyAndConsumeCode(deps.db, user.id, "password_reset", code))) return { ok: false, error: "code" };

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.newPassword);
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, error: "busy" };
    throw error;
  }
  await setPassword(deps.db, user.id, passwordHash);
  await markEmailVerified(deps.db, user.id);
  queueMail(deps, () => changedEmail({ locale: user.locale, to: user.email, name: user.displayName }));
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// The signed-in person's own settings

export type ChangePasswordResult = { ok: true } | { ok: false; error: "wrong_password" | "not_found" | "busy" } | { ok: false; error: "password"; issue: PasswordIssue };

/** Changes the password. Every other session ends; the one that asked (`keepToken`) stays. */
export async function changePassword(deps: AccountDeps, userId: string, input: { current: string; next: string; keepToken?: string }): Promise<ChangePasswordResult> {
  const user = await findUserById(deps.db, userId);
  if (!user) return { ok: false, error: "not_found" };
  try {
    if (!(await verifyPassword(input.current, user.passwordHash))) return { ok: false, error: "wrong_password" };
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, error: "busy" };
    throw error;
  }
  const issue = passwordIssue(input.next, user.email);
  if (issue !== null) return { ok: false, error: "password", issue };
  await setPassword(deps.db, user.id, await hashPassword(input.next), input.keepToken);
  queueMail(deps, () => changedEmail({ locale: user.locale, to: user.email, name: user.displayName }));
  return { ok: true };
}

export async function updateName(deps: AccountDeps, userId: string, name: string): Promise<{ ok: true } | { ok: false; error: "name" }> {
  const cleaned = cleanName(name);
  if (cleaned === null) return { ok: false, error: "name" };
  await setDisplayName(deps.db, userId, cleaned);
  return { ok: true };
}

/** Ends every session of the person, this one included. */
export async function signOutEverywhere(deps: AccountDeps, userId: string): Promise<number> {
  return closeAllSessions(deps.db, userId);
}

/** Deletes the account and everything in it, after the password is typed again. */
export async function deleteAccount(deps: AccountDeps, userId: string, password: string): Promise<{ ok: true } | { ok: false; error: "wrong_password" | "not_found" | "busy" }> {
  const user = await findUserById(deps.db, userId);
  if (!user) return { ok: false, error: "not_found" };
  try {
    if (!(await verifyPassword(password, user.passwordHash))) return { ok: false, error: "wrong_password" };
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, error: "busy" };
    throw error;
  }
  await deleteUser(deps.db, userId);
  return { ok: true };
}

export { lockSecondsFor };
