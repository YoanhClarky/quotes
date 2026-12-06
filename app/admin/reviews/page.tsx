import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/admin/auth";
import { isReviewStatus, listReviews, reviewStats, type ReviewForAdmin, type ReviewStatus } from "@/lib/account/reviews";
import { getPool } from "@/lib/db/pool";
import { LOCALE_INFO } from "@/lib/i18n/config";

import { deleteReviewAdminAction, setReviewStatusAction } from "../actions";
import { ConfirmButton } from "../_components/client";
import { flashMessage } from "../_components/flash";
import { Notice, PageTitle, Pager, dangerButton, first, pageNumber, primaryButton, queryString, secondaryButton } from "../_components/ui";

export const metadata: Metadata = { title: "Avis" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;
const when = new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" });

const FILTERS: Array<{ id: ReviewStatus | "all"; label: string }> = [
  { id: "pending", label: "À traiter" },
  { id: "published", label: "Publiés sur l'accueil" },
  { id: "hidden", label: "Masqués" },
  { id: "all", label: "Tous" },
];

const STATUS_LABEL: Record<ReviewStatus, string> = { pending: "À traiter", published: "Publié sur l'accueil", hidden: "Masqué" };

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-accent" aria-label={`${rating} sur 5`}>
      <span aria-hidden="true" className="tracking-wider">
        {"★".repeat(rating)}
        <span className="text-line">{"★".repeat(5 - rating)}</span>
      </span>
    </span>
  );
}

function Actions({ review, back }: { review: ReviewForAdmin; back: string }) {
  const change = (status: ReviewStatus, label: string, className: string) => (
    <form action={setReviewStatusAction}>
      <input type="hidden" name="id" value={review.id} />
      <input type="hidden" name="status" value={status} />
      <input type="hidden" name="back" value={back} />
      <button type="submit" className={className}>
        {label}
      </button>
    </form>
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      {review.status !== "published" && review.comment !== null ? change("published", "Publier sur l'accueil", primaryButton) : null}
      {review.status === "published" ? change("hidden", "Retirer de l'accueil", secondaryButton) : null}
      {review.status === "pending" ? change("hidden", "Ne pas publier", secondaryButton) : null}
      {review.status === "hidden" ? change("pending", "Remettre à traiter", secondaryButton) : null}
      <form action={deleteReviewAdminAction}>
        <input type="hidden" name="id" value={review.id} />
        <input type="hidden" name="back" value={back} />
        <ConfirmButton message="Supprimer cet avis pour de bon ? La personne pourra en écrire un autre." className={dangerButton}>
          Supprimer
        </ConfirmButton>
      </form>
    </div>
  );
}

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const requested = first(params.status);
  const status: ReviewStatus | "all" = isReviewStatus(requested) ? requested : requested === "all" ? "all" : "pending";
  const page = pageNumber(params.page);
  const flash = flashMessage(first(params.ok), first(params.err), first(params.n));

  const db = getPool();
  const stats = await reviewStats(db);
  if (stats === null) {
    return (
      <>
        <PageTitle eyebrow="Visiteurs" title="Avis" />
        <Notice tone="error">
          Les avis n&rsquo;existent pas encore dans la base. Sur le serveur, lancez <code>npm run db:migrate</code>.
        </Notice>
      </>
    );
  }
  const { items, total } = await listReviews(db, { status, page, pageSize: PAGE_SIZE });
  const counts: Record<string, number> = { pending: stats.pending, published: stats.published, hidden: stats.hidden, all: stats.total };

  return (
    <>
      <PageTitle eyebrow="Visiteurs" title="Avis" />
      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

      <p className="mb-6 max-w-2xl text-[0.9375rem] text-muted">
        Les visiteurs connectés donnent des étoiles et un commentaire. Rien n&rsquo;est visible tant que vous n&rsquo;avez pas publié : vous choisissez ce qui paraît sur la page d&rsquo;accueil, avec le prénom ou
        le nom que la personne a donné. Une personne qui modifie un avis déjà publié le remet à traiter. Aucune moyenne n&rsquo;est affichée au public.
      </p>

      {stats.total > 0 && (
        <p className="mb-6 text-[0.9375rem]">
          <span className="font-semibold">
            Note moyenne de tous les avis : {stats.average?.toLocaleString("fr", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} / 5
          </span>{" "}
          <span className="text-muted">
            ({stats.distribution.map((count, index) => `${index + 1} ★ : ${count}`).reverse().join(" · ")})
          </span>
        </p>
      )}

      <nav aria-label="Filtrer les avis" className="mb-6 flex flex-wrap gap-x-6 border-b border-line">
        {FILTERS.map((filter) => (
          <Link
            key={filter.id}
            href={`/admin/reviews${queryString({ status: filter.id })}`}
            prefetch={false}
            aria-current={filter.id === status ? "page" : undefined}
            className="-mb-px border-b-2 border-transparent py-2.5 text-[0.9375rem] font-medium text-muted hover:text-fg aria-[current=page]:border-accent aria-[current=page]:font-semibold aria-[current=page]:text-fg"
          >
            {filter.label} <span className="tabular-nums">({counts[filter.id]})</span>
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="border border-line p-8 text-center text-muted">{status === "pending" ? "Aucun avis à traiter." : "Aucun avis ici."}</p>
      ) : (
        <ul className="space-y-5">
          {items.map((review) => (
            <li key={review.id} className="border border-line p-5">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Stars rating={review.rating} />
                  <span className={`border px-1.5 py-0.5 text-xs font-semibold ${review.status === "published" ? "border-accent text-accent" : "border-line text-muted"}`}>{STATUS_LABEL[review.status]}</span>
                </div>
                <p className="text-sm text-muted">{when.format(review.updatedAt)}</p>
              </div>
              {review.comment !== null ? (
                <blockquote lang={LOCALE_INFO[review.locale].htmlLang} dir="auto" className="mt-3 whitespace-pre-line break-words text-base leading-relaxed">
                  {review.comment}
                </blockquote>
              ) : (
                <p className="mt-3 text-base italic text-muted">Étoiles seulement, pas de commentaire.</p>
              )}
              <p className="mt-3 break-words text-sm text-muted">
                <span className="font-semibold text-fg">{review.authorName}</span> · {review.email} · page en {LOCALE_INFO[review.locale].name}
              </p>
              <div className="mt-4">
                <Actions review={review} back={status} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pager page={page} total={total} pageSize={PAGE_SIZE} hrefFor={(target) => `/admin/reviews${queryString({ status, page: target })}`} />
    </>
  );
}
