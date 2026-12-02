"use client";

import type { AnchorHTMLAttributes } from "react";

import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE_SECONDS, type Locale } from "@/lib/i18n/config";

/** Keeps the language the visitor chose, so `/` opens in it next time. A functional cookie, set only on this click. */
function rememberLocale(locale: Locale): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

interface LocaleLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "hrefLang" | "onClick"> {
  locale: Locale;
  href: string;
  /** The `lang` / `hreflang` value of the target language. */
  htmlLang: string;
}

/**
 * A link to another language. It is a real `<a href>`, so it works without JavaScript and search
 * engines can follow it. The click only adds the cookie. It is not `next/link`, so the page is
 * fully reloaded and `<html lang dir>` is rewritten for the new language.
 */
export function LocaleLink({ locale, href, htmlLang, children, ...rest }: LocaleLinkProps) {
  return (
    <a {...rest} href={href} hrefLang={htmlLang} lang={htmlLang} onClick={() => rememberLocale(locale)}>
      {children}
    </a>
  );
}
