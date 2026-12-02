import { headers } from "next/headers";

import { NotFoundContent } from "@/components/site/not-found-content";
import { PageShell } from "@/components/site/page-shell";
import { LOCALE_HEADER, parseLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";

/**
 * The site's 404, for every address that has no page. Next.js answers it with a real 404 status and
 * a noindex tag. The language is the one the proxy found in the URL (`/fr/nope` is in French) or,
 * for a top-level address such as /about, the visitor's own language (see proxy.ts).
 *
 * It is deliberately the only 404 page: a `notFound()` thrown from a matched page makes Next.js fall
 * back to a client-rendered error shell with no HTML, which crawlers cannot read.
 */
export default async function NotFound() {
  const locale = parseLocale((await headers()).get(LOCALE_HEADER));
  const messages = await getMessages(locale);

  return (
    <PageShell locale={locale} messages={messages}>
      <NotFoundContent locale={locale} messages={messages} />
    </PageShell>
  );
}
