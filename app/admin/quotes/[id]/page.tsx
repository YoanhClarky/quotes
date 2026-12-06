import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/admin/auth";
import { getQuote } from "@/lib/admin/catalogue";
import { getPool } from "@/lib/db/pool";
import { QUOTE_ID_PATTERN } from "@/lib/quotes/types";

import { PageTitle, StatusBadge } from "../../_components/ui";
import { QuoteForm } from "../quote-form";

export const metadata: Metadata = { title: "Modifier une citation" };
export const dynamic = "force-dynamic";

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  if (!QUOTE_ID_PATTERN.test(id)) notFound();
  const quote = await getQuote(getPool(), id);
  if (quote === null) notFound();

  return (
    <>
      <PageTitle eyebrow="Citations" title="Modifier la citation">
        <StatusBadge status={quote.status} />
      </PageTitle>
      <QuoteForm
        initial={{
          id: quote.id,
          text: quote.text,
          language: quote.language,
          author: { slug: quote.authorSlug, label: quote.authorName },
          theme: { slug: quote.themeSlug, label: quote.themeName },
          status: quote.status,
          addedAt: quote.addedAt,
          translations: quote.translations,
          sourceTitles: quote.source?.title ?? {},
          sourceReference: quote.source?.reference ?? "",
        }}
      />
      <p className="mt-10 text-sm text-muted">
        Identifiant : <code>{quote.id}</code>
        {quote.isDemo ? " · citation de démonstration" : ""}
      </p>
    </>
  );
}
