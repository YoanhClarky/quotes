import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { databaseConfigured, getPool } from "../db/pool.ts";
import { clientIp } from "../security/client-ip.ts";
import { isSameOrigin } from "./origin.ts";
import { adminSchemaReady, closeSession, resolveSession, recordAudit, type AdminIdentity } from "./store.ts";

/**
 * The back office's door, for pages, Server Actions and route handlers. Every one of them asks
 * here, itself: a layout does not run again on a client-side navigation and a Server Action can be
 * called directly, so a check placed only in a layout or in the proxy would leave gaps.
 */

/** `__Host-` makes the browser refuse the cookie unless it is Secure, set for the exact host and for the whole site. */
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-quotes_admin" : "quotes_admin";

export function adminEnabled(): boolean {
  return databaseConfigured();
}

/** Enabled, and the database has the admin tables (migration 005). Without them nobody can be signed in. */
export async function adminReady(): Promise<boolean> {
  return adminEnabled() && (await adminSchemaReady(getPool()));
}

/** Who is signed in, or null. Looked up once per request, however many components ask. */
export const currentAdmin = cache(async (): Promise<AdminIdentity | null> => {
  if (!(await adminReady())) return null;
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return resolveSession(getPool(), token);
});

/** For a page: no session, no page, only the sign-in form. */
export async function requireAdmin(): Promise<AdminIdentity> {
  const admin = await currentAdmin();
  if (admin === null) redirect("/admin/login");
  return admin;
}

const COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  // Strict: the cookie is not sent when the request starts on another site, which is what blocks forged requests.
  sameSite: "strict",
  path: "/",
} as const;

export async function startSession(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, { ...COOKIE_ATTRIBUTES, expires: expiresAt });
}

/** Ends the session on the server first (the cookie alone is only a copy of the token), then forgets the cookie. */
export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const admin = token ? await currentAdmin() : null;
  if (token && (await adminReady())) await closeSession(getPool(), token);
  if (admin) await recordAudit(getPool(), { adminEmail: admin.email, action: "logout" });
  // Not `store.delete(...)`: that sends neither Secure nor SameSite, and a browser ignores a change to a
  // `__Host-` cookie that does not carry the attributes the prefix demands, so the cookie would stay.
  store.set(SESSION_COOKIE, "", { ...COOKIE_ATTRIBUTES, maxAge: 0 });
}

/** Who is calling, from the request headers of the current Server Action or route handler. */
export async function requestIp(): Promise<string | null> {
  return clientIp(await headers());
}

/** For a route handler that changes something: refuse a request that does not come from this site's own pages. */
export async function fromOwnPages(): Promise<boolean> {
  return isSameOrigin(await headers());
}

export class Unauthorized extends Error {
  constructor() {
    super("Authentication required.");
  }
}

/**
 * For a Server Action or route handler: the signed-in administrator, or an error. (`requireAdmin`
 * redirects, which suits a page; a handler answers with a status instead.)
 */
export async function adminOrThrow(): Promise<AdminIdentity> {
  const admin = await currentAdmin();
  if (admin === null) throw new Unauthorized();
  return admin;
}
