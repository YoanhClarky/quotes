import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { PagePath } from "@/lib/site";

import { Footer } from "./footer";
import { Header } from "./header";
import { MobileNav } from "./mobile-nav";

/**
 * The chrome shared by every page, in one language: skip link, header, main landmark and footer.
 * `pagePath` says which page is shown, so the language menus stay on it.
 */
export function PageShell({
  locale,
  messages,
  pagePath = "",
  account = null,
  children,
}: {
  locale: Locale;
  messages: Messages;
  pagePath?: PagePath;
  /** Who is signed in, if somebody is: the header then has their menu, the footer and the phone bar their creations. */
  account?: { name: string; email: string } | null;
  children: React.ReactNode;
}) {
  const signedIn = account !== null;
  return (
    <>
      <a href="#main" className="skip-link">
        {messages.skip}
      </a>
      <Header locale={locale} messages={messages} pagePath={pagePath} account={account} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <Footer locale={locale} messages={messages} pagePath={pagePath} signedIn={signedIn} />
      <MobileNav locale={locale} messages={messages} pagePath={pagePath} signedIn={signedIn} />
    </>
  );
}
