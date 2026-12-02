import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { PagePath } from "@/lib/site";

import { Banner } from "./banner";
import { Footer } from "./footer";
import { Header } from "./header";

/**
 * The chrome shared by every page, in one language: skip link, notice, header, main landmark,
 * footer. `pagePath` says which page is shown, so the language menus stay on it.
 */
export function PageShell({
  locale,
  messages,
  pagePath = "",
  children,
}: {
  locale: Locale;
  messages: Messages;
  pagePath?: PagePath;
  children: React.ReactNode;
}) {
  return (
    <>
      <a href="#main" className="skip-link">
        {messages.skip}
      </a>
      <Banner label={messages.header.early} text={messages.hero.status} />
      <Header locale={locale} messages={messages} pagePath={pagePath} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <Footer locale={locale} messages={messages} pagePath={pagePath} />
    </>
  );
}
