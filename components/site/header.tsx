import { LOCALES, LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath } from "@/lib/site";

import { LanguageMenu, type LanguageOption } from "./language-menu";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

export function languageOptions(): LanguageOption[] {
  return LOCALES.map((code) => ({
    code,
    name: LOCALE_INFO[code].name,
    htmlLang: LOCALE_INFO[code].htmlLang,
    href: localePath(code),
  }));
}

/**
 * Logo, navigation, language and theme controls, kept on one row and stuck to the top while the
 * page scrolls. The navigation names the sections that are planned: plain text, not links, because
 * those pages do not exist (the banner above says so). It is hidden on narrow screens, where it
 * would only take a row for nothing to click.
 */
export function Header({ locale, messages }: { locale: Locale; messages: Messages }) {
  const { header, controls } = messages;
  const planned = [header.nav.quotes, header.nav.authors, header.nav.topics, header.nav.create];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg">
      <div className="page-w flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 sm:gap-x-6">
        <Logo href={localePath(locale)} label={header.homeLabel} />

        <nav aria-label={header.navLabel} className="hidden flex-1 md:block">
          <ul className="flex flex-wrap items-center gap-x-7 gap-y-1 text-[0.9375rem] text-muted">
            {planned.map((name) => (
              <li key={name} title={header.soon} className="cursor-default">
                {name}
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <LanguageMenu current={locale} label={controls.language} options={languageOptions()} />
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
