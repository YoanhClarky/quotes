import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";

import { Banner } from "./banner";
import { Footer } from "./footer";
import { Header } from "./header";

/** The chrome shared by every page, in one language: skip link, notice, header, main landmark, footer. */
export function PageShell({ locale, messages, children }: { locale: Locale; messages: Messages; children: React.ReactNode }) {
  return (
    <>
      <a href="#main" className="skip-link">
        {messages.skip}
      </a>
      <Banner label={messages.header.soon} text={messages.hero.status} />
      <Header locale={locale} messages={messages} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
      <Footer locale={locale} messages={messages} />
    </>
  );
}
