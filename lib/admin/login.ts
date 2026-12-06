import { MAX_PASSWORD_LENGTH, PasswordBusyError, verifyPassword } from "./password.ts";
import {
  findAccountByEmail,
  looksLikeEmail,
  normalizeEmail,
  openSession,
  purgeSessions,
  recordAudit,
  registerFailure,
  registerSuccess,
  type AdminIdentity,
  type Db,
} from "./store.ts";
import { verifyTotp } from "./totp.ts";

export type LoginOutcome =
  | { ok: true; admin: AdminIdentity; token: string; expiresAt: Date }
  /** `invalid` covers every refusal (unknown account, wrong password, wrong code, locked, disabled): the visitor learns nothing from which. */
  | { ok: false; reason: "invalid" | "busy" }
  /** Only after the right password: the account has a second factor this server cannot read (see `totpProblem`). Not counted as a failed attempt. */
  | { ok: false; reason: "unreadable_second_factor" };

/**
 * One sign-in attempt. The password is always checked, even for an address that has no account, so
 * the answer takes the same time either way. A second factor, when the account has one, is only
 * looked at after the password is right, and a wrong one counts as a failed attempt like any other.
 */
export async function attemptLogin(
  db: Db,
  input: { email: string; password: string; code: string },
  now: () => number = Date.now,
): Promise<LoginOutcome> {
  const email = normalizeEmail(input.email);
  if (!looksLikeEmail(email) || input.password.length === 0 || input.password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, reason: "invalid" };
  }

  const account = await findAccountByEmail(db, email);
  let passwordOk: boolean;
  try {
    passwordOk = await verifyPassword(input.password, account?.passwordHash);
  } catch (error) {
    if (error instanceof PasswordBusyError) return { ok: false, reason: "busy" };
    throw error;
  }

  // A locked or disabled account refuses even the right password, and the attempt is not counted
  // (counting would let a stranger keep extending the lock).
  if (account === null || account.disabled || account.locked) return { ok: false, reason: "invalid" };

  if (!passwordOk) {
    await registerFailure(db, account.id);
    await recordAudit(db, { adminEmail: account.email, action: "login_failed", detail: { why: "password" } });
    return { ok: false, reason: "invalid" };
  }

  // A second factor that cannot be opened is not "no second factor": refusing is the only safe answer.
  // It is the server's problem and not the person's, so it is neither counted against the account nor silent.
  if (account.totpProblem !== null) {
    console.error(`[admin] Connexion refusée pour ${account.email} : ${account.totpProblem.message}`);
    await recordAudit(db, { adminEmail: account.email, action: "login_failed", detail: { why: "second_factor_unreadable", code: account.totpProblem.code } });
    return { ok: false, reason: "unreadable_second_factor" };
  }

  let totpStep: number | null = null;
  if (account.totpSecret !== null) {
    const checked = verifyTotp(account.totpSecret, input.code, now(), account.totpLastStep);
    if (!checked.ok) {
      await registerFailure(db, account.id);
      await recordAudit(db, { adminEmail: account.email, action: "login_failed", detail: { why: "code" } });
      return { ok: false, reason: "invalid" };
    }
    totpStep = checked.step;
  }

  await registerSuccess(db, account.id, totpStep);
  await purgeSessions(db);
  const session = await openSession(db, account.id);
  await recordAudit(db, { adminEmail: account.email, action: "login" });
  return { ok: true, admin: { id: account.id, email: account.email }, token: session.token, expiresAt: session.expiresAt };
}
