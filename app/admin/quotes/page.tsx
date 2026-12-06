import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/admin/auth";
import { getAuthor, getTheme, listQuotes } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";
import type { QuoteStatus } from "@/lib/quotes/types";

import { bulkQuotesAction } from "../actions";
import { ConfirmButton, EntityPicker, SelectAll } from "../_components/client";
import { flashMessage } from "../_components/flash";
import { Notice, PageTitle, Pager, StatusBadge, dangerButton, first, inputClass, pageNumber, primaryButton, queryString, secondaryButton, selectClass } from "../_components/ui";

export const metadata: Metadata = { title: "Citations" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const STATUSES: QuoteStatus[] = ["draft", "published", "archived"];
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export default async function QuotesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = first(params.q).trim().slice(0, 200);
  const statusParam = first(params.status);
  const status = STATUSES.find((value) => value === statusParam);
  const themeParam = first(params.theme);
  const authorParam = first(params.author);
  const theme = SLUG.test(themeParam) ? themeParam : undefined;
  const author = SLUG.test(authorParam) ? authorParam : undefined;
  const page = pageNumber(params.page);
  const flash = flashMessage(first(params.ok), first(params.err), first(params.n));

  const db = getPool();
  const [{ items, total }, themeRecord, authorRecord] = await Promise.all([
    listQuotes(db, { q: q || undefined, status, theme, author, page, pageSize: PAGE_SIZE }),
    theme ? getTheme(db, theme) : null,
    author ? getAuthor(db, author) : null,
  ]);

  const filters = { q, status, theme, author };
  const hrefFor = (target: number) => `/admin/quotes${queryString({ ...filters, page: target })}`;

  return (
    <>
      <PageTitle eyebrow="Catalogue" title="Citations">
        <Link href="/admin/quotes/new" className={primaryButton} prefetch={false}>
          Ajouter une citation
        </Link>
        <Link href="/admin/import" className={secondaryButton} prefetch={false}>
          Importer
        </Link>
      </PageTitle>

      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

      <form method="get" action="/admin/quotes" className="mb-8 grid gap-4 border border-line p-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1.4fr_1.4fr_auto]">
        <div>
          <label htmlFor="q" className="mb-1.5 block text-sm font-semibold">
            Rechercher dans le texte
          </label>
          <input id="q" name="q" type="search" defaultValue={q} maxLength={200} className={inputClass} />
        </div>
        <div>
          <label htmlFor="status" className="mb-1.5 block text-sm font-semibold">
            Statut
          </label>
          <select id="status" name="status" defaultValue={status ?? ""} className={selectClass}>
            <option value="">Tous</option>
            <option value="draft">Brouillons</option>
            <option value="published">Publiées</option>
            <option value="archived">Archivées</option>
          </select>
        </div>
        <div>
          <label htmlFor="author" className="mb-1.5 block text-sm font-semibold">
            Auteur
          </label>
          <EntityPicker name="author" kind="authors" initial={authorRecord ? { slug: authorRecord.slug, label: authorRecord.name.en } : null} placeholder="Tous les auteurs" />
        </div>
        <div>
          <label htmlFor="theme" className="mb-1.5 block text-sm font-semibold">
            Thème
          </label>
          <EntityPicker name="theme" kind="themes" initial={themeRecord ? { slug: themeRecord.slug, label: themeRecord.name.en } : null} placeholder="Tous les thèmes" />
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" className={secondaryButton}>
            Filtrer
          </button>
          {(q || status || theme || author) && (
            <Link href="/admin/quotes" prefetch={false} className="inline-flex h-11 items-center px-2 text-sm font-semibold underline underline-offset-4">
              Effacer
            </Link>
          )}
        </div>
      </form>

      <p className="mb-3 text-sm text-muted">
        {total.toLocaleString("fr")} citation{total > 1 ? "s" : ""}
        {q || status || theme || author ? " correspondent aux filtres" : ""}
      </p>

      {items.length === 0 ? (
        <p className="border border-line p-8 text-center text-muted">Aucune citation ne correspond.</p>
      ) : (
        <form action={bulkQuotesAction}>
          <input type="hidden" name="keep_q" value={q} />
          <input type="hidden" name="keep_status" value={status ?? ""} />
          <input type="hidden" name="keep_theme" value={theme ?? ""} />
          <input type="hidden" name="keep_author" value={author ?? ""} />
          <input type="hidden" name="keep_page" value={page} />

          <div className="overflow-x-auto border border-line">
            <table className="w-full border-collapse text-start text-[0.9375rem] sm:min-w-[44rem]">
              <thead className="bg-sunken text-start text-sm">
                <tr>
                  <th scope="col" className="w-10 px-3 py-2.5 text-start">
                    <SelectAll label="Tout cocher sur cette page" />
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-start font-semibold">
                    Citation
                  </th>
                  <th scope="col" className="hidden px-3 py-2.5 text-start font-semibold sm:table-cell">
                    Auteur
                  </th>
                  <th scope="col" className="hidden px-3 py-2.5 text-start font-semibold sm:table-cell">
                    Thème
                  </th>
                  <th scope="col" className="hidden px-3 py-2.5 text-start font-semibold sm:table-cell">
                    Statut
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((quote) => (
                  <tr key={quote.id} className="align-top hover:bg-sunken">
                    <td className="px-3 py-3">
                      <input type="checkbox" name="ids" value={quote.id} aria-label={`Cocher ${quote.id}`} className="size-4 accent-[var(--accent)]" />
                    </td>
                    <td className="max-w-md px-3 py-3">
                      <Link href={`/admin/quotes/${quote.id}`} prefetch={false} className="font-medium hover:text-accent" lang={quote.language}>
                        {quote.text.length > 160 ? `${quote.text.slice(0, 157)}...` : quote.text}
                      </Link>
                      <span className="mt-0.5 block text-xs text-muted">
                        {quote.language} · {quote.addedAt}
                        {quote.isDemo ? " · démo" : ""}
                      </span>
                      {/* On a phone the other columns do not fit: the same facts go under the text instead. */}
                      <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm sm:hidden">
                        <StatusBadge status={quote.status} />
                        <span>{quote.authorName}</span>
                        <span className="text-muted">{quote.themeName}</span>
                      </span>
                    </td>
                    <td className="hidden px-3 py-3 sm:table-cell">{quote.authorName}</td>
                    <td className="hidden px-3 py-3 sm:table-cell">{quote.themeName}</td>
                    <td className="hidden px-3 py-3 sm:table-cell">
                      <StatusBadge status={quote.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <fieldset className="mt-4 flex flex-wrap items-center gap-3">
            <legend className="sr-only">Actions sur les citations cochées</legend>
            <span className="text-sm text-muted">Pour les citations cochées :</span>
            <button type="submit" name="operation" value="publish" className={primaryButton}>
              Publier
            </button>
            <button type="submit" name="operation" value="draft" className={secondaryButton}>
              Remettre en brouillon
            </button>
            <button type="submit" name="operation" value="archive" className={secondaryButton}>
              Archiver
            </button>
            <ConfirmButton name="operation" value="delete" className={dangerButton} message="Supprimer définitivement les citations cochées ? Cette action est irréversible.">
              Supprimer
            </ConfirmButton>
          </fieldset>
        </form>
      )}

      <Pager page={page} total={total} pageSize={PAGE_SIZE} hrefFor={hrefFor} />
    </>
  );
}
