/**
 * Google Analytics (gtag.js), loaded directly rather than through Tag Manager: one variable to set,
 * nothing to configure at a third party. Same approach as the other Codigone sites.
 *
 * There is deliberately NO default measurement id. Each Codigone site has its own GA4 property,
 * and an invented id (or another site's) would send Quotes' visits to a property that is not
 * Quotes'. Nothing loads until `NEXT_PUBLIC_GA_MEASUREMENT_ID` is set, and the content security
 * policy opens the Google domains only while Analytics is on (lib/security/headers.ts).
 *
 * Both variables are read at BUILD time (NEXT_PUBLIC_*): rebuild after changing them.
 */
export interface GaConfig {
  enabled: boolean;
  measurementId: string;
}

/**
 * `NEXT_PUBLIC_GA_ENABLED=false` switches Analytics off even when an id is set. An id is "G-"
 * followed by capital letters and digits; anything else (a typo, a quote mark) is refused, because
 * the id is written into a script of the page and must not be able to break out of it.
 */
export function resolveGaConfig(enabledRaw: string | undefined, idRaw: string | undefined): GaConfig {
  const id = idRaw?.trim() ?? "";
  return {
    enabled: enabledRaw?.trim().toLowerCase() !== "false",
    measurementId: /^G-[A-Z0-9]{4,20}$/.test(id) ? id : "",
  };
}

export const gaConfig = resolveGaConfig(process.env.NEXT_PUBLIC_GA_ENABLED, process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID);

export function isGaActive(config: GaConfig = gaConfig): boolean {
  return config.enabled && config.measurementId !== "";
}

export function gaScriptSrc(measurementId: string): string {
  return `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
}

/** The inline snippet that starts gtag.js. It runs under the page's CSP nonce. */
export function gaInitScript(measurementId: string): string {
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(measurementId)});`;
}
