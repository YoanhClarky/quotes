import { notFound } from "next/navigation";

import { PageShell } from "@/components/site/page-shell";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";

/**
 * The chrome shared by every page of a language.
 *
 * A first segment that is not one of the eight languages never gets here in practice: the proxy
 * rewrites it to an address with no route, which Next.js answers with the site's own 404
 * (app/not-found.tsx). The check below is only a safety net.
 */
export default async function LanguageLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  return (
    <PageShell locale={lang} messages={await getMessages(lang)}>
      {children}
    </PageShell>
  );
}
