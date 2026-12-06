import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/admin/auth";
import { getTheme } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";
import { AUTHOR_SLUG_PATTERN, THEME_CATEGORIES } from "@/lib/quotes/types";

import { deleteThemeAction } from "../../actions";
import { ConfirmButton } from "../../_components/client";
import { EntryForm } from "../../_components/entry-form";
import { PageTitle, dangerButton } from "../../_components/ui";

export const metadata: Metadata = { title: "Modifier un thème" };
export const dynamic = "force-dynamic";

export default async function EditThemePage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin();
  const { slug } = await params;
  if (!AUTHOR_SLUG_PATTERN.test(slug)) notFound();
  const theme = await getTheme(getPool(), slug);
  if (theme === null) notFound();

  return (
    <>
      <PageTitle eyebrow="Thèmes" title={theme.name.en} />
      <EntryForm
        kind="theme"
        mode="edit"
        categories={THEME_CATEGORIES}
        listHref="/admin/themes"
        initial={{ slug: theme.slug, name: theme.name, years: {}, description: theme.description, category: theme.category }}
      />

      <section className="mt-12 max-w-3xl border-t border-line pt-8">
        <h2 className="eyebrow">Citations de ce thème</h2>
        <p className="mt-2 text-[0.9375rem]">
          {theme.quoteCount === 0 ? (
            "Aucune citation."
          ) : (
            <Link href={`/admin/quotes?theme=${theme.slug}`} prefetch={false} className="font-semibold underline underline-offset-4">
              Voir les {theme.quoteCount.toLocaleString("fr")} citation{theme.quoteCount > 1 ? "s" : ""}
            </Link>
          )}
        </p>

        <h2 className="eyebrow mt-8">Supprimer</h2>
        {theme.quoteCount > 0 ? (
          <p className="mt-2 text-[0.9375rem] text-muted">Impossible tant que ce thème a des citations : déplacez-les ou supprimez-les d’abord.</p>
        ) : (
          <form action={deleteThemeAction} className="mt-3">
            <input type="hidden" name="slug" value={theme.slug} />
            <ConfirmButton message={`Supprimer définitivement le thème « ${theme.name.en} » ?`} className={dangerButton}>
              Supprimer ce thème
            </ConfirmButton>
          </form>
        )}
      </section>
    </>
  );
}
