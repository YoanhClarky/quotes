import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { PageShell } from "@/components/site/page-shell";
import { currentUser } from "@/lib/account/auth";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { PAGE_HEADER, isPagePath } from "@/lib/site";

/**
 * The chrome shared by every page of a language. The proxy says which page it is (a header it
 * always overwrites), so the language menu can stay on the same page when the language changes.
 *
 * A first segment that is not one of the eight languages never gets here in practice: the proxy
 * rewrites it to an address with no route, which Next.js answers with the site's own 404
 * (app/not-found.tsx). The check below is only a safety net.
 */
export default async function LanguageLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const requested = (await headers()).get(PAGE_HEADER);
  const user = await currentUser();

  return (
    <PageShell
      locale={lang}
      messages={await getMessages(lang)}
      pagePath={isPagePath(requested) ? requested : ""}
      account={user === null ? null : { name: user.displayName, email: user.email }}
    >
      {children}
    </PageShell>
  );
}
