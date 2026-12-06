import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { deleteReviewAction } from "@/app/account-actions";
import { AccountNav } from "@/components/account/account-nav";
import { ConfirmButton } from "@/components/account/confirm";
import { ReviewForm } from "@/components/account/review-form";
import { requireUser } from "@/lib/account/auth";
import { getMyReview, MAX_REVIEW_COMMENT } from "@/lib/account/reviews";
import { getPool } from "@/lib/db/pool";
import { isLocale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/account/review">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/account/review", { title: account.review.metaTitle, description: account.review.lead }, false);
}

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

const dangerClass = "inline-flex h-12 items-center justify-center border border-accent px-6 text-base font-semibold text-accent hover:bg-accent hover:text-on-accent";

export default async function ReviewPage({ params, searchParams }: PageProps<"/[lang]/account/review">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const user = await requireUser(lang, "/account/review");
  const query = await searchParams;
  const messages = await getMessages(lang);
  const { account } = messages;
  const t = account.review;
  const mine = await getMyReview(getPool(), user.id);

  const flashText: Record<string, string> = { saved: t.flashSaved, updated: t.flashUpdated, deleted: t.flashDeleted };
  const ok = first(query.ok);
  const err = first(query.err);
  const flash = err === "too_many" ? { error: true, text: account.errors.tooMany } : Object.hasOwn(flashText, ok) ? { error: false, text: flashText[ok] } : null;

  return (
    <section aria-labelledby="review-title">
      <div className="page-w pb-16 pt-2 sm:pb-28 sm:pt-6">
        <AccountNav lang={lang} current={null} labels={{ label: account.nav.label, creations: account.nav.creations, profile: account.nav.profile, signOut: account.settings.signOut }} />
        <h1 id="review-title" className="mt-6 text-balance font-serif text-[clamp(1.75rem,4.6vw,3.25rem)] font-medium leading-[1.05] tracking-tight">
          {t.title}
        </h1>
        <p className="mt-3 max-w-xl text-base text-muted">{t.lead}</p>

        {flash ? (
          <p role={flash.error ? "alert" : "status"} className={`mt-6 max-w-xl border px-3 py-2.5 text-[0.9375rem] ${flash.error ? "border-accent text-accent" : "border-line bg-sunken"}`}>
            {flash.text}
          </p>
        ) : null}

        {mine ? (
          <p className="mt-6 max-w-xl text-base">
            {mine.published ? t.statusPublished : t.statusPending} <span className="text-muted">{t.editNote}</span>
          </p>
        ) : null}

        <div className="mt-8 max-w-xl">
          <ReviewForm
            lang={lang}
            initial={{ rating: mine?.rating ?? 0, comment: mine?.comment ?? "" }}
            max={MAX_REVIEW_COMMENT}
            labels={{
              legend: t.ratingLegend,
              stars: messages.reviews.stars,
              commentLabel: t.commentLabel,
              placeholder: t.commentPlaceholder,
              nameNote: interpolate(t.nameNote, { name: user.displayName }),
              submit: mine ? t.update : t.submit,
              working: account.working,
            }}
          />
          {mine ? (
            <form action={deleteReviewAction} className="mt-10 border-t border-line pt-8">
              <input type="hidden" name="lang" value={lang} />
              <ConfirmButton message={t.deleteConfirm} className={dangerClass}>
                {t.delete}
              </ConfirmButton>
            </form>
          ) : null}
        </div>
      </div>
    </section>
  );
}
