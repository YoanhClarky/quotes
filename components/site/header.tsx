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
 * Logo, navigation, language and theme controls. The navigation names the sections that are
 * planned: they are plain text with a "Soon" label, not links, because those pages do not exist.
 */
export function Header({ locale, messages }: { locale: Locale; messages: Messages }) {
  const { header, controls } = messages;
  const planned = [header.nav.quotes, header.nav.authors, header.nav.topics, header.nav.create];

  return (
    <header className="border-b border-line">
      <div className="page-w flex flex-wrap items-center justify-between gap-x-8 gap-y-4 py-4">
        <Logo href={localePath(locale)} label={header.homeLabel} />

        <nav aria-label={header.navLabel} className="order-last w-full md:order-none md:w-auto md:flex-1">
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted">
            <li>
              <span className="badge">{header.soon}</span>
            </li>
            {planned.map((name) => (
              <li key={name}>{name}</li>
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
