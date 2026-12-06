import { Stars } from "@/components/site/stars";
import { LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { PublishedReview } from "@/lib/account/reviews";
import { localePath } from "@/lib/site";

/**
 * What visitors say about the site: the reviews an administrator chose to show, nothing else. No average
 * and no count are given, and no rating markup for search engines: a score made of reviews that were
 * picked says more than the truth. The whole section is left out while there is nothing to show.
 */
export function Reviews({ reviews, locale, messages }: { reviews: PublishedReview[]; locale: Locale; messages: Messages }) {
  if (reviews.length === 0) return null;
  const { reviews: t } = messages;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="scroll-mt-16 border-t border-line">
      <div className="page-w py-16 sm:py-24">
        <p className="eyebrow">{t.eyebrow}</p>
        <h2 id="reviews-title" className="mt-3 max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
          {t.title}
        </h2>

        <ul className="mt-12 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {reviews.map((review) => (
            <li key={review.id} className="min-w-0 bg-bg p-6 sm:p-8">
              <figure className="flex h-full flex-col">
                <Stars rating={review.rating} label={interpolate(t.stars, { rating: review.rating })} />
                {/* The words are a stranger's, shown as text only: any language, any direction, any length. */}
                <blockquote lang={LOCALE_INFO[review.locale].htmlLang} dir="auto" className="mt-4 whitespace-pre-line break-words text-pretty text-base leading-relaxed">
                  {review.comment}
                </blockquote>
                <figcaption className="mt-auto break-words pt-5 text-sm font-semibold">{review.authorName}</figcaption>
              </figure>
            </li>
          ))}
        </ul>

        <p className="mt-8">
          <a href={localePath(locale, "/account/review")} className="inline-flex min-h-11 items-center text-base font-semibold underline underline-offset-4 hover:text-accent">
            {t.cta}
          </a>
        </p>
      </div>
    </section>
  );
}
