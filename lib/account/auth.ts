import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { databaseConfigured, getPool } from "../db/pool.ts";
import type { Locale } from "../i18n/config.ts";
import { clientIp } from "../security/client-ip.ts";
import { localePath, type PagePath } from "../site.ts";
import { configurationProblem, SESSION_COOKIE, type AccountsProblem } from "./config.ts";
import { accountSchemaReady, closeSession, resolveSession, type UserIdentity } from "./store.ts";

/**
 * The visitor accounts' door, for pages and Server Actions. As for the back office, every page and
 * action asks who is calling itself: a layout does not run again on a client-side navigation, and
 * a Server Action is an address anyone can post to.
 */

/** Why accounts cannot be used right now, or null when they can. */
export async function accountsProblem(): Promise<AccountsProblem | null> {
  if (!databaseConfigured()) return "no_database";
  const config = configurationProblem();
  if (config !== null) return config;
  return (await accountSchemaReady(getPool())) ? null : "no_tables";
}

/**
 * Who is signed in, or null. Asked once per request however many components want it, and not at
 * all (no database query) for a visitor who has no cookie, which is nearly every visit.
 */
export const currentUser = cache(async (): Promise<UserIdentity | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  if ((await accountsProblem()) !== null) return null;
  return resolveSession(getPool(), token);
});

/** For a page that needs somebody signed in: otherwise the sign-in page, which brings them back. */
export async function requireUser(locale: Locale, comeBackTo: PagePath): Promise<UserIdentity> {
  const user = await currentUser();
  if (user === null) redirect(`${localePath(locale, "/login")}?next=${encodeURIComponent(localePath(locale, comeBackTo))}`);
  return user;
}

const COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  // Lax rather than Strict: a visitor who arrives from a link (a shared page, a mail) is still signed in. Server Actions check where a post comes from.
  sameSite: "lax",
  path: "/",
} as const;

export async function startUserSession(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, { ...COOKIE_ATTRIBUTES, expires: expiresAt });
}

export async function currentToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** Ends the session on the server first (the cookie is only a copy of the token), then forgets the cookie. */
export async function endUserSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token && (await accountsProblem()) === null) await closeSession(getPool(), token);
  // Not `store.delete(...)`: for a `__Host-` cookie the browser ignores a removal that lacks Secure.
  store.set(SESSION_COOKIE, "", { ...COOKIE_ATTRIBUTES, maxAge: 0 });
}

export async function requestAddress(): Promise<string | null> {
  return clientIp(await headers());
}
