import type { Db } from "../admin/store.ts";
import type { Locale } from "../i18n/config.ts";

/**
 * Reviews of the site. A signed-in visitor gives stars and, if they want, a comment (`saveReview`). It
 * is private: it reaches the back office (`listReviews`) and shows nowhere until an administrator
 * publishes it (`setReviewStatus`), and then only on the home page (`listPublishedReviews`).
 *
 * Every function a visitor can reach takes their id and only touches their own row. Nothing public
 * carries an id, an e-mail address or a date of birth of anybody: a published review is stars, words
 * and the name the person had when they sent it.
 *
 * No average of the published reviews is offered anywhere on purpose: the administrators pick which
 * reviews to show, so a score made of the chosen ones would say more than the truth. The back office
 * has the real figure, made of all of them (`reviewStats`).
 */

export const MAX_REVIEW_COMMENT = 600;
export const REVIEW_STATUSES = ["pending", "published", "hidden"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export function isReviewStatus(value: unknown): value is ReviewStatus {
  return typeof value === "string" && (REVIEW_STATUSES as readonly string[]).includes(value);
}

/** A rating as a form sends it: the whole number 1 to 5, as a string or a number, and nothing else. */
export function parseRating(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^[1-5]$/.test(text)) return null;
  return Number(text);
}

/** What is not writing: C0 and C1 controls except the line break and the tab, zero-width and direction marks, the byte order mark. */
const HIDDEN = new RegExp(
  "[" +
    [
      [0x00, 0x08],
      [0x0b, 0x1f],
      [0x7f, 0x9f],
      [0x200b, 0x200f],
      [0x202a, 0x202e],
      [0x2066, 0x2069],
      [0xfeff, 0xfeff],
    ]
      .map(([from, to]) => String.fromCharCode(from) + "-" + String.fromCharCode(to))
      .join("") +
    "]",
  "g",
);

export type CommentResult = { ok: true; comment: string | null } | { ok: false; error: "too_long" };

/**
 * The comment of a review: line breaks kept (at most one blank line in a row), every other control
 * character dropped, the ends trimmed. Nothing, or only spaces, is "no comment". It is only ever
 * shown as text, never as markup, so there is nothing else to remove.
 */
export function cleanComment(value: unknown): CommentResult {
  if (value === null || value === undefined) return { ok: true, comment: null };
  if (typeof value !== "string") return { ok: false, error: "too_long" };
  const text = value
    .replace(/\r\n?/g, "\n")
    // Control characters, bidirectional overrides, zero-width marks and the byte order mark: none is writing, some hide it.
    .replace(HIDDEN, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text === "") return { ok: true, comment: null };
  if (Array.from(text).length > MAX_REVIEW_COMMENT) return { ok: false, error: "too_long" };
  return { ok: true, comment: text };
}

export interface MyReview {
  rating: number;
  comment: string | null;
  /** Whether it is on the home page. The person is not told more than that: pending and hidden look the same. */
  published: boolean;
  updatedAt: Date;
}

export async function getMyReview(db: Db, userId: string): Promise<MyReview | null> {
  const result = await db.query<{ rating: number; comment: string | null; status: ReviewStatus; updated_at: Date }>(
    "SELECT rating, comment, status, updated_at FROM reviews WHERE user_id = $1",
    [userId],
  );
  const row = result.rows[0];
  return row ? { rating: row.rating, comment: row.comment, published: row.status === "published", updatedAt: row.updated_at } : null;
}

export interface SaveReviewInput {
  rating: number;
  comment: string | null;
  /** The name the person has now: what would be shown. */
  authorName: string;
  /** The language of the page it was written on. */
  locale: Locale;
}

/**
 * Makes or replaces the person's review. Changing a review that is published puts it back to
 * "pending": it is read again before it is shown again, so a review cannot be swapped for other words
 * once it has been approved. Sending the same thing again changes nothing, whatever its status.
 * Returns whether it was a first review.
 */
export async function saveReview(db: Db, userId: string, input: SaveReviewInput): Promise<{ created: boolean }> {
  const result = await db.query<{ created: boolean }>(
    `INSERT INTO reviews (user_id, rating, comment, author_name, locale)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET
       rating = EXCLUDED.rating,
       comment = EXCLUDED.comment,
       author_name = EXCLUDED.author_name,
       locale = EXCLUDED.locale,
       status = CASE WHEN (reviews.rating, reviews.comment, reviews.author_name) IS NOT DISTINCT FROM (EXCLUDED.rating, EXCLUDED.comment, EXCLUDED.author_name) THEN reviews.status ELSE 'pending' END,
       published_at = CASE WHEN (reviews.rating, reviews.comment, reviews.author_name) IS NOT DISTINCT FROM (EXCLUDED.rating, EXCLUDED.comment, EXCLUDED.author_name) THEN reviews.published_at ELSE NULL END,
       updated_at = CASE WHEN (reviews.rating, reviews.comment, reviews.author_name) IS NOT DISTINCT FROM (EXCLUDED.rating, EXCLUDED.comment, EXCLUDED.author_name) THEN reviews.updated_at ELSE now() END
     RETURNING (xmax = 0) AS created`,
    [userId, input.rating, input.comment, input.authorName, input.locale],
  );
  return { created: result.rows[0].created };
}

export async function deleteMyReview(db: Db, userId: string): Promise<boolean> {
  const result = await db.query("DELETE FROM reviews WHERE user_id = $1", [userId]);
  return (result.rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------------------------------------
// The home page

export interface PublishedReview {
  id: string;
  rating: number;
  comment: string;
  authorName: string;
  /** The language of the page it was written on (a guess at the language of the words). */
  locale: Locale;
}

/** Whether the error is "that table does not exist": the migration that makes it has not been run yet. */
function tableMissing(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "42P01";
}

/**
 * The reviews an administrator chose to show, newest first, those written in `preferLocale` before the
 * others. Before the reviews migration has been run there are none, and that is not an error.
 */
export async function listPublishedReviews(db: Db, { limit, preferLocale }: { limit: number; preferLocale: Locale }): Promise<PublishedReview[]> {
  try {
    const result = await db.query<{ id: string; rating: number; comment: string; author_name: string; locale: Locale }>(
      `SELECT id, rating, comment, author_name, locale FROM reviews
       WHERE status = 'published' AND comment IS NOT NULL
       ORDER BY (locale = $2) DESC, published_at DESC, id
       LIMIT $1`,
      [limit, preferLocale],
    );
    return result.rows.map((row) => ({ id: row.id, rating: row.rating, comment: row.comment, authorName: row.author_name, locale: row.locale }));
  } catch (error) {
    if (tableMissing(error)) return [];
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// The back office

export interface ReviewStats {
  total: number;
  pending: number;
  published: number;
  hidden: number;
  /** Of every review, whatever its status: the real figure. Null when there are none. */
  average: number | null;
  /** How many reviews have 1, 2, 3, 4 and 5 stars. */
  distribution: [number, number, number, number, number];
}

/** Null before the reviews migration has been run. */
export async function reviewStats(db: Db): Promise<ReviewStats | null> {
  const ready = await db.query<{ ok: boolean }>("SELECT to_regclass('reviews') IS NOT NULL AS ok");
  if (!ready.rows[0].ok) return null;
  const result = await db.query<{ total: string; pending: string; published: string; hidden: string; average: string | null; stars: number[] | null }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE status = 'pending') AS pending,
            count(*) FILTER (WHERE status = 'published') AS published,
            count(*) FILTER (WHERE status = 'hidden') AS hidden,
            avg(rating)::numeric(3,2) AS average,
            ARRAY[count(*) FILTER (WHERE rating = 1), count(*) FILTER (WHERE rating = 2), count(*) FILTER (WHERE rating = 3),
                  count(*) FILTER (WHERE rating = 4), count(*) FILTER (WHERE rating = 5)]::int[] AS stars
     FROM reviews`,
  );
  const row = result.rows[0];
  const stars = row.stars ?? [0, 0, 0, 0, 0];
  return {
    total: Number(row.total),
    pending: Number(row.pending),
    published: Number(row.published),
    hidden: Number(row.hidden),
    average: row.average === null ? null : Number(row.average),
    distribution: [stars[0], stars[1], stars[2], stars[3], stars[4]],
  };
}

export interface ReviewForAdmin {
  id: string;
  rating: number;
  comment: string | null;
  authorName: string;
  email: string;
  locale: Locale;
  status: ReviewStatus;
  createdAt: Date;
  updatedAt: Date;
  publishedAt: Date | null;
}

export async function listReviews(db: Db, { status, page, pageSize }: { status: ReviewStatus | "all"; page: number; pageSize: number }): Promise<{ items: ReviewForAdmin[]; total: number }> {
  const where = status === "all" ? "" : "WHERE r.status = $1";
  const params: unknown[] = status === "all" ? [] : [status];
  const count = await db.query<{ total: string }>(`SELECT count(*) AS total FROM reviews r ${where}`, params);
  const rows = await db.query<{
    id: string;
    rating: number;
    comment: string | null;
    author_name: string;
    email: string;
    locale: Locale;
    status: ReviewStatus;
    created_at: Date;
    updated_at: Date;
    published_at: Date | null;
  }>(
    `SELECT r.id, r.rating, r.comment, r.author_name, u.email, r.locale, r.status, r.created_at, r.updated_at, r.published_at
     FROM reviews r JOIN users u ON u.id = r.user_id ${where}
     ORDER BY r.updated_at DESC, r.id
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, pageSize, (Math.max(1, page) - 1) * pageSize],
  );
  return {
    total: Number(count.rows[0].total),
    items: rows.rows.map((row) => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      authorName: row.author_name,
      email: row.email,
      locale: row.locale,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      publishedAt: row.published_at,
    })),
  };
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Publishes, hides or sets a review back to "waiting". Only a review with a comment can be published
 * (stars alone have nothing to show). Publishing a review that is already published keeps the date it
 * was published.
 */
export async function setReviewStatus(db: Db, id: string, status: ReviewStatus): Promise<"ok" | "gone" | "no_comment"> {
  if (!ID.test(id)) return "gone";
  const result = await db.query<{ comment: string | null }>(
    `UPDATE reviews SET status = $2,
       published_at = CASE WHEN $2 = 'published' THEN COALESCE(published_at, now()) ELSE NULL END
     WHERE id = $1 AND ($2 <> 'published' OR comment IS NOT NULL)
     RETURNING comment`,
    [id, status],
  );
  if ((result.rowCount ?? 0) > 0) return "ok";
  const exists = await db.query("SELECT 1 FROM reviews WHERE id = $1", [id]);
  return (exists.rowCount ?? 0) > 0 ? "no_comment" : "gone";
}

/** Deletes a review whoever wrote it. */
export async function deleteReview(db: Db, id: string): Promise<boolean> {
  if (!ID.test(id)) return false;
  const result = await db.query("DELETE FROM reviews WHERE id = $1", [id]);
  return (result.rowCount ?? 0) > 0;
}
