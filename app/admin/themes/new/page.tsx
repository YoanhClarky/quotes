import type { Metadata } from "next";

import { requireAdmin } from "@/lib/admin/auth";
import { THEME_CATEGORIES } from "@/lib/quotes/types";

import { EntryForm } from "../../_components/entry-form";
import { PageTitle } from "../../_components/ui";

export const metadata: Metadata = { title: "Ajouter un thème" };
export const dynamic = "force-dynamic";

export default async function NewThemePage() {
  await requireAdmin();
  return (
    <>
      <PageTitle eyebrow="Thèmes" title="Ajouter un thème" />
      <EntryForm kind="theme" mode="create" categories={THEME_CATEGORIES} listHref="/admin/themes" initial={{ slug: "", name: {}, years: {}, description: {}, category: "general" }} />
    </>
  );
}
