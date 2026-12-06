import type { Metadata } from "next";

import { requireAdmin } from "@/lib/admin/auth";
import { listPublicCreations } from "@/lib/account/creations";
import { getPool } from "@/lib/db/pool";
import { visitorStats } from "@/lib/admin/visitors";

import { takeDownCreationAction } from "../actions";
import { ConfirmButton } from "../_components/client";
import { flashMessage } from "../_components/flash";
import { Notice, PageTitle, Pager, dangerButton, first, pageNumber, queryString } from "../_components/ui";

export const metadata: Metadata = { title: "Liens publics" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;
const when = new Intl.DateTimeFormat("fr", { dateStyle: "medium", timeStyle: "short" });

export default async function PublicCreationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const page = pageNumber(params.page);
  const flash = flashMessage(first(params.ok), first(params.err), first(params.n));

  const db = getPool();
  if ((await visitorStats(db)) === null) {
    return (
      <>
        <PageTitle eyebrow="Visiteurs" title="Liens publics" />
        <Notice tone="error">
          Les comptes visiteurs n&rsquo;existent pas encore dans la base. Sur le serveur, lancez <code>npm run db:migrate</code>.
        </Notice>
      </>
    );
  }
  const { items, total } = await listPublicCreations(db, { page, pageSize: PAGE_SIZE });

  return (
    <>
      <PageTitle eyebrow="Visiteurs" title="Liens publics" />
      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

      <p className="mb-6 max-w-2xl text-[0.9375rem] text-muted">
        Une personne peut publier une création : elle devient visible par quiconque a son adresse. Retirez ici ce qui ne devrait pas être public ; la création reste à la
        personne, seul le lien disparaît. Les liens ne sont jamais indexés.
      </p>

      <p className="mb-3 text-sm text-muted">
        {total.toLocaleString("fr")} lien{total > 1 ? "s" : ""} public{total > 1 ? "s" : ""}
      </p>

      {items.length === 0 ? (
        <p className="border border-line p-8 text-center text-muted">Aucun lien public.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.id} className="flex min-w-0 flex-col border border-line">
              <a href={`/c/${item.slug}/image?v=${item.publishedAt.getTime()}`} target="_blank" rel="noreferrer" className="block aspect-square bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element -- the image is served as it was made by our own route */}
                <img src={`/c/${item.slug}/image?v=${item.publishedAt.getTime()}`} alt={item.title ?? item.slug} loading="lazy" className="size-full object-contain" />
              </a>
              <div className="flex flex-1 flex-col gap-3 p-3">
                <div className="min-w-0 text-[0.9375rem]">
                  <p className="break-words font-semibold">{item.title ?? "Sans titre"}</p>
                  <p className="mt-1 break-all text-sm text-muted">{item.ownerEmail}</p>
                  <p className="text-sm text-muted">{when.format(item.publishedAt)}</p>
                </div>
                <div className="mt-auto flex flex-wrap items-center gap-3">
                  <a href={`/en/c/${item.slug}`} target="_blank" rel="noreferrer" className="text-sm font-semibold underline underline-offset-4 hover:text-accent">
                    Voir la page
                  </a>
                  <form action={takeDownCreationAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <ConfirmButton message="Retirer ce lien public ? La création reste à son auteur." className={dangerButton}>
                      Retirer
                    </ConfirmButton>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pager page={page} total={total} pageSize={PAGE_SIZE} hrefFor={(target) => `/admin/creations${queryString({ page: target })}`} />
    </>
  );
}
