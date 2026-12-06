import type { Metadata } from "next";

import { requireAdmin } from "@/lib/admin/auth";

import { PageTitle } from "../../_components/ui";
import { EMPTY_QUOTE, QuoteForm } from "../quote-form";

export const metadata: Metadata = { title: "Ajouter une citation" };
export const dynamic = "force-dynamic";

export default async function NewQuotePage() {
  await requireAdmin();
  return (
    <>
      <PageTitle eyebrow="Citations" title="Ajouter une citation" />
      <QuoteForm initial={EMPTY_QUOTE} />
    </>
  );
}
