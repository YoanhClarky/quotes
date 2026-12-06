import type { Metadata } from "next";

import { requireAdmin } from "@/lib/admin/auth";
import { AUTHOR_CATEGORIES } from "@/lib/quotes/types";

import { EntryForm } from "../../_components/entry-form";
import { PageTitle } from "../../_components/ui";

export const metadata: Metadata = { title: "Ajouter un auteur" };
export const dynamic = "force-dynamic";

export default async function NewAuthorPage() {
  await requireAdmin();
  return (
    <>
      <PageTitle eyebrow="Auteurs" title="Ajouter un auteur" />
      <EntryForm kind="author" mode="create" categories={AUTHOR_CATEGORIES} listHref="/admin/authors" initial={{ slug: "", name: {}, years: {}, description: {}, category: "literature" }} />
    </>
  );
}
