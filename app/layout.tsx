import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";

import { GoogleAnalytics } from "@/components/site/google-analytics";
import { LOCALE_HEADER, LOCALE_INFO, parseLocale } from "@/lib/i18n/config";
import { SITE } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  applicationName: SITE.name,
  // Each page sets its own title, description and Open Graph in full (lib/seo.ts).
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f3" },
    { media: "(prefers-color-scheme: dark)", color: "#14130f" },
  ],
  colorScheme: "light dark",
};

/**
 * The root layout writes `<html lang dir>` from the language the proxy found in the URL. Reading
 * request headers makes every page dynamic, which the per-request CSP nonce requires anyway.
 *
 * Switching language must be a full page load (a plain link, not next/link): a client-side
 * navigation would keep this layout, and with it the old `lang` and `dir`.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  const info = LOCALE_INFO[parseLocale(requestHeaders.get(LOCALE_HEADER))];
  const nonce = requestHeaders.get("x-nonce") ?? undefined;

  return (
    // The theme script sets `data-theme` before React runs, hence suppressHydrationWarning.
    <html lang={info.htmlLang} dir={info.dir} className={`${fontVariables} h-full`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <GoogleAnalytics nonce={nonce} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
