import type { Locale } from "./config.ts";
import type { Messages } from "./messages/en.ts";

export type { Messages };

/**
 * One loader per language, so a request only reads the dictionary it needs. Server components
 * call `getMessages` and hand plain strings to the few client components, so no dictionary is
 * ever shipped to the browser.
 */
const loaders: Record<Locale, () => Promise<Messages>> = {
  en: () => import("./messages/en.ts").then((m) => m.en),
  fr: () => import("./messages/fr.ts").then((m) => m.fr),
  es: () => import("./messages/es.ts").then((m) => m.es),
  pt: () => import("./messages/pt.ts").then((m) => m.pt),
  de: () => import("./messages/de.ts").then((m) => m.de),
  it: () => import("./messages/it.ts").then((m) => m.it),
  ar: () => import("./messages/ar.ts").then((m) => m.ar),
  zh: () => import("./messages/zh.ts").then((m) => m.zh),
};

export function getMessages(locale: Locale): Promise<Messages> {
  return loaders[locale]();
}
