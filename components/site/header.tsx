import { LOCALES, LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath, type PagePath } from "@/lib/site";

import { LanguageMenu, type LanguageOption } from "./language-menu";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export function languageOptions(pagePath: PagePath = ""): LanguageOption[] {
  return LOCALES.map((code) => ({
    code,
    name: LOCALE_INFO[code].name,
    htmlLang: LOCALE_INFO[code].htmlLang,
    href: localePath(code, pagePath),
  }));
}

/**
 * Logo, navigation, language and theme controls, kept on one row and stuck to the top while the
 * page scrolls. The navigation links to quotes, authors, topics and the visual creator.
 * It is hidden on narrow screens, where it would only take a row: phones reach the
 * same pages from the footer and from the quotes themselves.
 */
export function Header({ locale, messages, pagePath = "" }: { locale: Locale; messages: Messages; pagePath?: PagePath }) {
  const { header, controls } = messages;
  const inQuotes = pagePath === "/quotes";
  const inTopics = pagePath === "/topics" || pagePath.startsWith("/topics/");
  const inAuthors = pagePath === "/authors" || pagePath.startsWith("/authors/");

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg">
      <div className="page-w flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 sm:gap-x-6">
        <Logo href={localePath(locale)} label={header.homeLabel} />

        <nav aria-label={header.navLabel} className="hidden flex-1 md:block">
          <ul className="flex flex-wrap items-center gap-x-7 gap-y-1 text-[0.9375rem] text-muted">
            <li>
              <a
                href={localePath(locale, "/quotes")}
                aria-current={inQuotes ? "page" : undefined}
                className="font-medium text-fg underline-offset-4 hover:underline aria-[current=page]:text-accent"
              >
                {header.nav.quotes}
              </a>
            </li>
            <li>
              <a
                href={localePath(locale, "/authors")}
                aria-current={inAuthors ? "page" : undefined}
                className="font-medium text-fg underline-offset-4 hover:underline aria-[current=page]:text-accent"
              >
                {header.nav.authors}
              </a>
            </li>
            <li>
              <a
                href={localePath(locale, "/topics")}
                aria-current={inTopics ? "page" : undefined}
                className="font-medium text-fg underline-offset-4 hover:underline aria-[current=page]:text-accent"
              >
                {header.nav.topics}
              </a>
            </li>
            <li>
              <a
                href={localePath(locale, "/create")}
                aria-current={pagePath === "/create" ? "page" : undefined}
                className="font-medium text-fg underline-offset-4 hover:underline aria-[current=page]:text-accent"
              >
                {header.nav.create}
              </a>
            </li>
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <LanguageMenu current={locale} label={controls.language} options={languageOptions(pagePath)} />
          <ThemeToggle
            labels={{
              group: controls.theme,
              light: controls.themeLight,
              dark: controls.themeDark,
              system: controls.themeSystem,
            }}
          />
        </div>
      </div>
    </header>
  );
}
