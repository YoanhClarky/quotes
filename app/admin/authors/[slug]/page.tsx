import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/admin/auth";
import { getAuthor } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";
import { AUTHOR_CATEGORIES, AUTHOR_SLUG_PATTERN } from "@/lib/quotes/types";

import { deleteAuthorAction } from "../../actions";
import { ConfirmButton } from "../../_components/client";
import { EntryForm } from "../../_components/entry-form";
import { PageTitle, dangerButton } from "../../_components/ui";

export const metadata: Metadata = { title: "Modifier un auteur" };
export const dynamic = "force-dynamic";

export default async function EditAuthorPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdmin();
  const { slug } = await params;
  if (!AUTHOR_SLUG_PATTERN.test(slug)) notFound();
  const author = await getAuthor(getPool(), slug);
  if (author === null) notFound();

  return (
    <>
      <PageTitle eyebrow="Auteurs" title={author.name.en} />
      <EntryForm
        kind="author"
        mode="edit"
        categories={AUTHOR_CATEGORIES}
        listHref="/admin/authors"
        initial={{ slug: author.slug, name: author.name, years: author.years, description: author.description, category: author.category }}
      />

      <section className="mt-12 max-w-3xl border-t border-line pt-8">
        <h2 className="eyebrow">Citations de cet auteur</h2>
        <p className="mt-2 text-[0.9375rem]">
          {author.quoteCount === 0 ? (
            "Aucune citation."
          ) : (
            <Link href={`/admin/quotes?author=${author.slug}`} prefetch={false} className="font-semibold underline underline-offset-4">
              Voir les {author.quoteCount.toLocaleString("fr")} citation{author.quoteCount > 1 ? "s" : ""}
            </Link>
          )}
        </p>

        <h2 className="eyebrow mt-8">Supprimer</h2>
        {author.quoteCount > 0 ? (
          <p className="mt-2 text-[0.9375rem] text-muted">Impossible tant que cet auteur a des citations : déplacez-les ou supprimez-les d’abord.</p>
        ) : (
          <form action={deleteAuthorAction} className="mt-3">
            <input type="hidden" name="slug" value={author.slug} />
            <ConfirmButton message={`Supprimer définitivement ${author.name.en} ?`} className={dangerButton}>
              Supprimer cet auteur
            </ConfirmButton>
          </form>
        )}
      </section>
    </>
  );
}
