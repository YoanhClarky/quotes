import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { accountsProblem } from "@/lib/account/auth";
import { getPublicCreation } from "@/lib/account/creations";
import { getPool } from "@/lib/db/pool";
import { LOCALE_INFO, isLocale, LOCALES } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { SITE, absoluteUrl, localePath, publicCreationPath } from "@/lib/site";
import { VISUAL_FORMATS } from "@/lib/visual/formats";

/** The public creation behind an address, or null (no such address, withdrawn, or accounts off). */
async function load(slug: string) {
  if ((await accountsProblem()) !== null) return null;
  return getPublicCreation(getPool(), slug);
}

const imagePath = (slug: string, version: number) => `/c/${slug}/image?v=${version}`;

export async function generateMetadata({ params }: PageProps<"/[lang]/c/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  const info = LOCALE_INFO[lang];
  const creation = await load(slug);
  const title = creation?.title ? `${creation.title} | ${SITE.name}` : account.public.metaTitle;
  const description = interpolate(account.public.madeWith, { host: new URL(SITE.url).host });
  // Shared by link, never listed: out of search, but its address must give a rich preview.
  const base: Metadata = { title: { absolute: title }, description, robots: { index: false, follow: false } };
  if (creation === null) return base;

  const format = VISUAL_FORMATS[creation.design.format];
  const image = { url: absoluteUrl(imagePath(slug, creation.publishedAt.getTime())), width: format.width, height: format.height, alt: title };
  const url = absoluteUrl(localePath(lang, publicCreationPath(slug)));
  return {
    ...base,
    openGraph: {
      type: "website",
      siteName: SITE.name,
      locale: info.ogLocale,
      alternateLocale: LOCALES.filter((other) => other !== lang).map((other) => LOCALE_INFO[other].ogLocale),
      url,
      title,
      description,
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/**
 * The public page of a creation: the image, a line saying where it was made, and a way to make one.
 * Nothing about who made it. Not found, withdrawn or unavailable is a plain page saying so (and
 * `noindex`): `notFound()` from here would give a bare error shell in this app.
 */
export default async function PublicCreationPage({ params }: PageProps<"/[lang]/c/[slug]">) {
  const { lang, slug } = await params;
  if (!isLocale(lang)) notFound();
  const { account } = await getMessages(lang);
  const t = account.public;
  const creation = await load(slug);

  if (creation === null) {
    return (
      <section aria-labelledby="public-title">
        <div className="page-w pb-16 pt-10 text-center sm:pb-28 sm:pt-20">
          <h1 id="public-title" className="font-serif text-[clamp(1.5rem,4vw,2.5rem)] font-medium leading-tight">
            {t.unavailable}
          </h1>
          <p className="mt-8">
            <a href={localePath(lang, "/create")} className="inline-flex h-12 items-center justify-center bg-accent px-6 text-base font-semibold text-on-accent hover:opacity-90">
              {t.cta}
            </a>
          </p>
        </div>
      </section>
    );
  }

  const format = VISUAL_FORMATS[creation.design.format];
  const alt = creation.design.quoteId === null ? creation.design.own.text : t.title;

  return (
    <section aria-labelledby="public-title">
      <div className="page-w pb-16 pt-6 sm:pb-28 sm:pt-14">
        <h1 id="public-title" className="text-balance font-serif text-[clamp(1.5rem,4vw,2.5rem)] font-medium leading-tight">
          {creation.title ?? t.title}
        </h1>
        <div className="mx-auto mt-8 max-w-xl">
          {/* eslint-disable-next-line @next/next/no-img-element -- the image is served by our own route as it was made; there is nothing to optimise */}
          <img
            src={imagePath(slug, creation.publishedAt.getTime())}
            alt={alt}
            width={format.width}
            height={format.height}
            className="h-auto w-full border border-line"
          />
          <p className="mt-4 text-center text-base text-muted">{interpolate(t.madeWith, { host: new URL(SITE.url).host })}</p>
          <p className="mt-6 text-center">
            <a href={localePath(lang, "/create")} className="inline-flex h-12 items-center justify-center bg-accent px-6 text-base font-semibold text-on-accent hover:opacity-90">
              {t.cta}
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}
