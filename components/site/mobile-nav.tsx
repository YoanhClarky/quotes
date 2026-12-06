import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath, type PagePath } from "@/lib/site";

import { CreateIcon, PenIcon, QuoteIcon, TagIcon, UserIcon } from "./icons";

/**
 * The navigation of a phone: five places along the bottom edge, where a thumb reaches. The header's own
 * navigation is hidden below the `md` width (it would need a row of its own), and an app opened from the
 * home screen has no address bar to type in, so this bar is how the sections are reached there. It does not
 * exist from `md` up.
 *
 * It sits above the home indicator of phones that have one (`safe-area-inset-bottom`), and `globals.css`
 * hides it while a text field is being typed in, so it never rides up on the keyboard.
 */
export function MobileNav({ locale, messages, pagePath = "", signedIn = false }: { locale: Locale; messages: Messages; pagePath?: PagePath; signedIn?: boolean }) {
  const { header } = messages;
  const inSection = (section: string) => pagePath === section || pagePath.startsWith(`${section}/`);
  const items = [
    { href: localePath(locale, "/quotes"), label: header.nav.quotes, icon: <QuoteIcon />, current: pagePath === "/quotes" },
    { href: localePath(locale, "/authors"), label: header.nav.authors, icon: <PenIcon />, current: inSection("/authors") },
    { href: localePath(locale, "/topics"), label: header.nav.topics, icon: <TagIcon />, current: inSection("/topics") },
    { href: localePath(locale, "/create"), label: header.nav.createShort, icon: <CreateIcon />, current: pagePath === "/create" },
    {
      href: localePath(locale, signedIn ? "/account" : "/login"),
      label: header.nav.account,
      icon: <UserIcon />,
      current: inSection("/account") || pagePath === "/login" || pagePath === "/register",
    },
  ];

  return (
    <>
      <nav
        aria-label={header.navLabel}
        className="mobile-nav fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)] md:hidden"
      >
        <ul className="grid grid-cols-5">
          {items.map((item) => (
            <li key={item.href} className="min-w-0">
              <a
                href={item.href}
                aria-current={item.current ? "page" : undefined}
                className="flex min-h-14 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-[0.6875rem] font-medium leading-tight text-muted hover:text-fg aria-[current=page]:text-accent"
              >
                {item.icon}
                <span className="max-w-full truncate">{item.label}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {/* Keeps the end of the page, the footer, from being hidden behind the bar. */}
      <div aria-hidden="true" className="mobile-nav-space md:hidden" />
    </>
  );
}
