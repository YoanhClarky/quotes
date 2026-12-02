import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Customize } from "@/components/home/customize";
import { DemoQuotes } from "@/components/home/demo-quotes";
import { Hero } from "@/components/home/hero";
import { VisualPreview } from "@/components/home/visual-preview";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { presentQuote } from "@/lib/quotes/present";
import { getQuoteRepository } from "@/lib/quotes/repository";
import { homeMetadata, websiteJsonLd } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return homeMetadata(lang, await getMessages(lang));
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const messages = await getMessages(lang);
  const { items } = await getQuoteRepository().list({ limit: 10, page: 1 });
  const views = items.map((quote) => presentQuote(quote, lang));

  // The preview sets the shortest quote: it has to fit three small frames.
  const shortest = views.reduce((best, view) => (view.text.length < best.text.length ? view : best), views[0]);

  return (
    <>
      <Hero messages={messages} />
      <DemoQuotes views={views} locale={lang} messages={messages} />
      {shortest ? <VisualPreview view={shortest} locale={lang} messages={messages} /> : null}
      <Customize locale={lang} messages={messages} />
      {/* JSON-LD is data, not script: the CSP does not apply. "<" is escaped so no value can close the tag. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd(lang, messages)).replace(/</g, "\\u003c") }}
      />
    </>
  );
}
