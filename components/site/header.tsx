import { logoutAction } from "@/app/account-actions";
import { LOCALES, LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath, type PagePath } from "@/lib/site";

import { AccountMenu } from "./account-menu";
import { LanguageMenu, type LanguageOption } from "./language-menu";
import { SearchIcon, UserIcon } from "./icons";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

/** Which page of the account menu is open, if one is. */
function accountPage(pagePath: PagePath): "creations" | "profile" | "review" | null {
  if (pagePath === "/account") return "creations";
  if (pagePath === "/account/settings") return "profile";
  if (pagePath === "/account/review") return "review";
  return null;
}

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
export function Header({ locale, messages, pagePath = "", account = null }: { locale: Locale; messages: Messages; pagePath?: PagePath; account?: { name: string; email: string } | null }) {
  const { header, controls, search } = messages;
  const { menu, nav: accountNav, app, settings } = messages.account;
  const inQuotes = pagePath === "/quotes";
  const inTopics = pagePath === "/topics" || pagePath.startsWith("/topics/");
  const inAuthors = pagePath === "/authors" || pagePath.startsWith("/authors/");

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg pt-[env(safe-area-inset-top)]">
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
          <a
            href={localePath(locale, "/search")}
            aria-label={search.label}
            aria-current={pagePath === "/search" ? "page" : undefined}
            className="inline-flex h-11 min-w-11 items-center justify-center text-fg hover:text-accent aria-[current=page]:text-accent"
          >
            <SearchIcon width={20} height={20} />
          </a>
          {account ? (
            // Signed in: who they are, their creations and profile, the app, and the way out, from every page.
            <AccountMenu
              name={account.name}
              email={account.email}
              creationsHref={localePath(locale, "/account")}
              profileHref={localePath(locale, "/account/settings")}
              reviewHref={localePath(locale, "/account/review")}
              current={accountPage(pagePath)}
              labels={{
                menu: menu.label,
                signedInAs: menu.signedInAs,
                creations: header.myCreations,
                profile: accountNav.profile,
                review: messages.account.review.menuLabel,
                install: { install: app.install, ios: app.ios, installed: app.installed },
              }}
            >
              <form action={logoutAction}>
                <input type="hidden" name="lang" value={locale} />
                <button type="submit" className="flex min-h-12 w-full items-center px-4 text-start text-[0.9375rem] font-medium text-fg hover:bg-sunken">
                  {settings.signOut}
                </button>
              </form>
            </AccountMenu>
          ) : (
            // Signed out: a text link from sm up; on a phone only the icon, so the row stays on one line.
            <a
              href={localePath(locale, "/login")}
              aria-label={header.signIn}
              aria-current={pagePath === "/login" ? "page" : undefined}
              className="inline-flex h-11 min-w-11 items-center justify-center gap-2 px-2 text-[0.9375rem] font-medium text-fg hover:text-accent aria-[current=page]:text-accent"
            >
              <UserIcon width={20} height={20} />
              <span className="hidden sm:inline">{header.signIn}</span>
            </a>
          )}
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
