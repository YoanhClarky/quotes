import { databaseConfigured, getPool } from "../db/pool.ts";
import type { Locale } from "../i18n/config.ts";
import { listPublishedReviews, type PublishedReview } from "./reviews.ts";

/** How many reviews the home page shows at most. */
export const HOME_REVIEWS = 6;

/**
 * The reviews for the home page. This section must never take the page down: with no database (the demo
 * data), before the reviews migration has been run, or when the database does not answer, the page is
 * simply shown without it, and a line in the log says why in the last case.
 */
export async function reviewsForHome(locale: Locale): Promise<PublishedReview[]> {
  if (!databaseConfigured()) return [];
  try {
    return await listPublishedReviews(getPool(), { limit: HOME_REVIEWS, preferLocale: locale });
  } catch (error) {
    console.error(JSON.stringify({ type: "reviews", event: "home_list_failed", error: error instanceof Error ? error.message : "unknown" }));
    return [];
  }
}
