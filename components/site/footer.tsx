import { LOCALES, LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { SITE, localePath, type PagePath } from "@/lib/site";

import { LocaleLink } from "./locale-link";
import { Logo } from "./logo";

/**
 * Navigation to the sections of this page, the legal pages that are still to be written (plain
 * text with a note saying so: no link to a page that does not exist) and the language list.
 */
export function Footer({ locale, messages, pagePath = "", signedIn = false }: { locale: Locale; messages: Messages; pagePath?: PagePath; signedIn?: boolean }) {
  const { footer, header } = messages;
  // Absolute, so they work from the creator page as well as from the home page.
  const home = localePath(locale);
  const explore = [
    { href: localePath(locale, "/quotes"), label: footer.explore.quotes },
    { href: localePath(locale, "/create"), label: footer.explore.create },
    { href: localePath(locale, "/topics"), label: footer.explore.topics },
    { href: localePath(locale, "/authors"), label: footer.explore.authors },
    { href: `${home}#demo`, label: footer.explore.demo },
    { href: `${home}#customize`, label: footer.explore.customize },
  ];
  const legal = [footer.legal.privacy, footer.legal.terms, footer.legal.notice, footer.legal.contact];

  return (
    <footer className="border-t border-line bg-sunken">
      <div className="page-w py-14">
        <div className="grid gap-12 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <Logo href={localePath(locale)} label={header.homeLabel} />
            <p className="mt-4 max-w-xs text-sm text-muted">{footer.tagline}</p>
            <h2 className="eyebrow mt-8">{footer.account.title}</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {(signedIn
                ? [{ href: localePath(locale, "/account"), label: footer.account.creations }]
                : [
                    { href: localePath(locale, "/login"), label: footer.account.signIn },
                    { href: localePath(locale, "/register"), label: footer.account.register },
                  ]
              ).map((item) => (
                <li key={item.href}>
                  <a href={item.href} className="text-fg underline-offset-4 hover:underline">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <nav aria-labelledby="footer-explore">
            <h2 id="footer-explore" className="eyebrow">
              {footer.exploreTitle}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {explore.map((item) => (
                <li key={item.href}>
                  <a href={item.href} className="text-fg underline-offset-4 hover:underline">
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="eyebrow">{footer.legalTitle}</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted">
              {legal.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted">{footer.legalNote}</p>
          </div>

          <nav aria-labelledby="footer-languages">
            <h2 id="footer-languages" className="eyebrow">
              {footer.languagesTitle}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {LOCALES.map((code) => (
                <li key={code}>
                  <LocaleLink
                    locale={code}
                    href={localePath(code, pagePath)}
                    htmlLang={LOCALE_INFO[code].htmlLang}
                    aria-current={code === locale ? "true" : undefined}
                    className="text-fg underline-offset-4 hover:underline aria-[current=true]:font-semibold aria-[current=true]:text-accent"
                  >
                    {LOCALE_INFO[code].name}
                  </LocaleLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-sm text-muted">
          <p>{interpolate(footer.rights, { year: new Date().getFullYear() })}</p>
          <p>
            <a href={SITE.parent.url} className="underline-offset-4 hover:text-fg hover:underline">
              {footer.product}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
