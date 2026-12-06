import { randomBytes } from "node:crypto";

/**
 * Settings of the visitor accounts, in one place. Environment variables are read through functions,
 * not at import, so tests can change them and a missing one is noticed when it is needed.
 */

/** `__Host-` makes the browser refuse the cookie unless it is Secure, set for this exact host and for the whole site. */
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-quotes_session" : "quotes_session";

/** A session ends 30 days after sign-in, or after 14 days without a visit. */
export const SESSION_ABSOLUTE_SECONDS = 30 * 24 * 60 * 60;
export const SESSION_IDLE_SECONDS = 14 * 24 * 60 * 60;

/** What one person may keep. Generous for a person, small for somebody filling the database. */
export const MAX_CREATIONS = 500;
export const MAX_COLLECTIONS = 50;
/** Public links at once, per person: each holds a picture of up to 2 MB. */
export const MAX_PUBLIC_LINKS = 50;

/** Registration can be closed without redeploying (SIGNUPS=closed): people who have an account still sign in. */
export function signupsOpen(env: Record<string, string | undefined> = process.env): boolean {
  return env.SIGNUPS?.trim().toLowerCase() !== "closed";
}

const DEV_SECRET = Symbol.for("quotes.account.devSecret");

/**
 * The key the one-time codes are signed with (AUTH_SECRET, at least 32 characters). In development
 * a random one is made for the life of the process, so nothing has to be set to try the accounts.
 * In production there is no such fallback: without the key the accounts are off, because a key
 * that is guessable or that changes at each start would make the codes worthless or unusable.
 */
export function authSecret(env: Record<string, string | undefined> = process.env): string | null {
  const configured = env.AUTH_SECRET?.trim();
  if (configured) return configured.length >= 32 ? configured : null;
  if (env.NODE_ENV === "production") return null;
  const store = globalThis as typeof globalThis & { [DEV_SECRET]?: string };
  store[DEV_SECRET] ??= randomBytes(32).toString("hex");
  return store[DEV_SECRET];
}

/** Whether a mail server is configured (the same variables as the other Codigone sites). */
export function smtpConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.MAIL_HOST?.trim() && env.MAIL_USER?.trim() && env.MAIL_PASSWORD?.trim());
}

export type AccountsProblem = "no_database" | "no_secret" | "no_mail" | "no_tables";

/**
 * Why accounts cannot work right now, or null when they can. In production both a key and a mail
 * server are required: without mail nobody can confirm an address, and printing codes in a log
 * (what development does) would hand them to anyone who can read it.
 */
export function configurationProblem(env: Record<string, string | undefined> = process.env): Exclude<AccountsProblem, "no_database" | "no_tables"> | null {
  if (authSecret(env) === null) return "no_secret";
  if (env.NODE_ENV === "production" && !smtpConfigured(env)) return "no_mail";
  return null;
}
