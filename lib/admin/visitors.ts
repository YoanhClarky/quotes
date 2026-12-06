import type { Db } from "./store.ts";

/**
 * What the back office knows about the visitor accounts: only counts, and the public links (which
 * it can take down). It never reads a visitor's password hash, sessions or private creations. The
 * accounts live in a later migration (006): before it is run these answer "no accounts yet" rather
 * than failing.
 */

export interface VisitorStats {
  visitors: number;
  confirmed: number;
  creations: number;
  publicLinks: number;
}

export async function visitorStats(db: Db): Promise<VisitorStats | null> {
  const ready = await db.query<{ ok: boolean }>("SELECT to_regclass('users') IS NOT NULL AND to_regclass('creations') IS NOT NULL AS ok");
  if (!ready.rows[0].ok) return null;
  const result = await db.query<{ visitors: string; confirmed: string; creations: string; public_links: string }>(
    `SELECT (SELECT count(*) FROM users) AS visitors,
            (SELECT count(*) FROM users WHERE email_verified_at IS NOT NULL) AS confirmed,
            (SELECT count(*) FROM creations) AS creations,
            (SELECT count(*) FROM creations WHERE public_slug IS NOT NULL) AS public_links`,
  );
  const row = result.rows[0];
  return { visitors: Number(row.visitors), confirmed: Number(row.confirmed), creations: Number(row.creations), publicLinks: Number(row.public_links) };
}
