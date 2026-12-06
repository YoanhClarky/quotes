import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/admin/auth";
import { listThemes } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";
import { THEME_CATEGORIES } from "@/lib/quotes/types";

import { flashMessage } from "../_components/flash";
import { Notice, PageTitle, Pager, first, inputClass, pageNumber, primaryButton, queryString, secondaryButton, selectClass } from "../_components/ui";

export const metadata: Metadata = { title: "Thèmes" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function ThemesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdmin();
  const params = await searchParams;
  const q = first(params.q).trim().slice(0, 200);
  const categoryParam = first(params.category);
  const category = THEME_CATEGORIES.find((value) => value === categoryParam);
  const page = pageNumber(params.page);
  const flash = flashMessage(first(params.ok), first(params.err), first(params.n));

  const { items, total } = await listThemes(getPool(), { q: q || undefined, category, page, pageSize: PAGE_SIZE });
  const hrefFor = (target: number) => `/admin/themes${queryString({ q, category, page: target })}`;

  return (
    <>
      <PageTitle eyebrow="Catalogue" title="Thèmes">
        <Link href="/admin/themes/new" className={primaryButton} prefetch={false}>
          Ajouter un thème
        </Link>
        <Link href="/admin/import" className={secondaryButton} prefetch={false}>
          Importer
        </Link>
      </PageTitle>

      {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}

      <form method="get" action="/admin/themes" className="mb-8 grid gap-4 border border-line p-4 sm:grid-cols-[2fr_1fr_auto]">
        <div>
          <label htmlFor="q" className="mb-1.5 block text-sm font-semibold">
            Rechercher (nom dans n’importe quelle langue, ou slug)
          </label>
          <input id="q" name="q" type="search" defaultValue={q} maxLength={200} className={inputClass} />
        </div>
        <div>
          <label htmlFor="category" className="mb-1.5 block text-sm font-semibold">
            Catégorie
          </label>
          <select id="category" name="category" defaultValue={category ?? ""} className={selectClass}>
            <option value="">Toutes</option>
            {THEME_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2">
          <button type="submit" className={secondaryButton}>
            Filtrer
          </button>
          {(q || category) && (
            <Link href="/admin/themes" prefetch={false} className="inline-flex h-11 items-center px-2 text-sm font-semibold underline underline-offset-4">
              Effacer
            </Link>
          )}
        </div>
      </form>

      <p className="mb-3 text-sm text-muted">
        {total.toLocaleString("fr")} thème{total > 1 ? "s" : ""}
      </p>

      {items.length === 0 ? (
        <p className="border border-line p-8 text-center text-muted">Aucun thème ne correspond.</p>
      ) : (
        <div className="overflow-x-auto border border-line">
          <table className="w-full border-collapse text-[0.9375rem] sm:min-w-[36rem]">
            <thead className="bg-sunken text-sm">
              <tr>
                <th scope="col" className="px-3 py-2.5 text-start font-semibold">
                  Nom
                </th>
                <th scope="col" className="hidden px-3 py-2.5 text-start font-semibold sm:table-cell">
                  Catégorie
                </th>
                <th scope="col" className="px-3 py-2.5 text-end font-semibold">
                  Citations
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((theme) => (
                <tr key={theme.slug} className="hover:bg-sunken">
                  <td className="px-3 py-2.5">
                    <Link href={`/admin/themes/${theme.slug}`} prefetch={false} className="font-medium hover:text-accent">
                      {theme.name.en}
                    </Link>
                    <span className="block text-xs text-muted">{theme.slug}</span>
                    <span className="mt-1 block text-sm text-muted sm:hidden">{theme.category}</span>
                  </td>
                  <td className="hidden px-3 py-2.5 sm:table-cell">{theme.category}</td>
                  <td className="px-3 py-2.5 text-end tabular-nums">
                    {theme.quoteCount > 0 ? (
                      <Link href={`/admin/quotes?theme=${theme.slug}`} prefetch={false} className="underline underline-offset-4">
                        {theme.quoteCount}
                      </Link>
                    ) : (
                      0
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pager page={page} total={total} pageSize={PAGE_SIZE} hrefFor={hrefFor} />
    </>
  );
}
