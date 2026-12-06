import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { VisualCreator, type CreatorLabels } from "@/components/create/visual-creator";
import { currentUser } from "@/lib/account/auth";
import { getCreation, listCollections } from "@/lib/account/creations";
import type { CreationDesign } from "@/lib/account/design";
import { getPool } from "@/lib/db/pool";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { QUOTE_ID_PATTERN, toPublicQuote } from "@/lib/quotes/types";
import { createMetadata, creatorJsonLd } from "@/lib/seo";
import { SITE } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/create">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return createMetadata(lang, await getMessages(lang));
}

/**
 * The visual creator. The page itself is a server component that hands the published quotes and the
 * texts to the client component, which draws the image in the visitor's browser.
 */
export default async function CreatePage({ params, searchParams }: PageProps<"/[lang]/create">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  // "?quote=q_..." starts the creator on that quote (the link on every quote block). Anything that
  // is not a well-formed id is ignored, and the component ignores an id it does not have.
  const query = await searchParams;
  const wanted = query.quote;
  const initialQuoteId = typeof wanted === "string" && QUOTE_ID_PATTERN.test(wanted) ? wanted : undefined;

  // Somebody signed in can reopen a creation of theirs ("?creation=<id>") and save into collections.
  // A creation that is not theirs, or does not exist, is simply not found: the creator opens empty.
  const user = await currentUser();
  const collections = user ? await listCollections(getPool(), user.id) : [];
  const record = user && typeof query.creation === "string" ? await getCreation(getPool(), user.id, query.creation) : null;
  const initialDesign: CreationDesign | null = record?.design ?? null;

  const messages = await getMessages(lang);
  const { create, preview } = messages;
  const repository = getQuoteRepository();
  const { items } = await repository.list({ limit: 10, page: 1 });
  let quotes = items.map(toPublicQuote);
  // The creator lists ten quotes. A creation made on another one needs that one in the list.
  if (initialDesign?.quoteId && !quotes.some((candidate) => candidate.id === initialDesign.quoteId)) {
    const extra = await repository.findById(initialDesign.quoteId);
    if (extra) quotes = [toPublicQuote(extra), ...quotes];
  }

  const labels: CreatorLabels = { ...create, styles: preview.styles, formats: preview.formats };

  return (
    <section aria-labelledby="create-title">
      <div className="page-w pb-16 pt-5 sm:pb-28 sm:pt-16">
        <h1
          id="create-title"
          className="text-balance font-serif text-[clamp(1.75rem,4.6vw,3.75rem)] font-medium leading-[1.05] tracking-tight"
        >
          {create.title}
        </h1>
        <p className="mt-2 max-w-2xl text-pretty text-[0.9375rem] leading-snug text-muted sm:mt-5 sm:text-xl sm:leading-relaxed">{create.lead}</p>

        <noscript>
          <p className="mt-8 border border-line bg-sunken p-4 text-base">{create.noScript}</p>
        </noscript>

        <div className="mt-4 sm:mt-12">
          <VisualCreator
            // A different creation is a different creator: its settings are read once, when it appears.
            key={record?.id ?? "new"}
            quotes={quotes}
            locale={lang}
            labels={labels}
            brand={new URL(SITE.url).host}
            initialQuoteId={initialQuoteId}
            initialDesign={initialDesign}
            initialCreation={record ? { id: record.id, title: record.title, collectionId: record.collectionId, publicSlug: record.publicSlug } : null}
            account={{ signedIn: user !== null, collections }}
            accountLabels={{ save: messages.account.save, share: messages.account.share }}
            accountFailure={messages.account.errors.generic}
          />
        </div>
      </div>

      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(creatorJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}
