import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { VisualCreator, type CreatorLabels } from "@/components/create/visual-creator";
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
  const wanted = (await searchParams).quote;
  const initialQuoteId = typeof wanted === "string" && QUOTE_ID_PATTERN.test(wanted) ? wanted : undefined;

  const messages = await getMessages(lang);
  const { create, preview } = messages;
  const { items } = await getQuoteRepository().list({ limit: 10, page: 1 });
  const quotes = items.map(toPublicQuote);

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
          <VisualCreator quotes={quotes} locale={lang} labels={labels} brand={new URL(SITE.url).host} initialQuoteId={initialQuoteId} />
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
