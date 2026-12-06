import { LOCALE_INFO, isLocale } from "@/lib/i18n/config";
import type { ActivityKind, Dimension, Granularity, Preset } from "@/lib/visual/activity";

/** The words of the back office (French) for what the activity records. */

export const PRESET_LABEL: Record<Preset, string> = { today: "Aujourd'hui", "7d": "7 jours", "30d": "30 jours", "90d": "90 jours", "12m": "12 mois", all: "Tout" };

/** What the period before is called, for "compared with ...". */
export const PREVIOUS_LABEL: Record<Preset | "custom", string> = {
  today: "hier",
  "7d": "les 7 jours précédents",
  "30d": "les 30 jours précédents",
  "90d": "les 90 jours précédents",
  "12m": "les 12 mois précédents",
  all: "",
  custom: "la période précédente de même durée",
};

export const GRANULARITY_LABEL: Record<Granularity, string> = { day: "Par jour", week: "Par semaine", month: "Par mois" };
export const GRANULARITY_TITLE: Record<Granularity, string> = { day: "par jour", week: "par semaine", month: "par mois" };

export const KIND_LABEL: Record<ActivityKind, { plural: string; event: string }> = {
  download: { plural: "Téléchargés", event: "Téléchargement" },
  save: { plural: "Enregistrés", event: "Enregistrement" },
};

export const DIMENSION_TITLE: Record<Dimension, string> = {
  format: "Format",
  background: "Fond",
  font: "Police",
  textSource: "Texte",
  audience: "Compte",
  locale: "Langue de la page",
};

const VALUE_LABEL: Record<Exclude<Dimension, "locale">, Record<string, string>> = {
  format: { square: "Carré", portrait: "Portrait", story: "Story", landscape: "Paysage" },
  background: { paper: "Papier", ink: "Encre", clay: "Argile", color: "Couleur au choix", image: "Photo" },
  font: { serif: "Serif", elegant: "Élégante", sans: "Sans serif", hand: "Manuscrite", display: "Affiche" },
  textSource: { library: "Citation de la bibliothèque", own: "Texte libre" },
  audience: { account: "Avec un compte", anonymous: "Sans compte" },
};

export function valueLabel(dimension: Dimension, value: string): string {
  if (dimension === "locale") return isLocale(value) ? LOCALE_INFO[value].name : value;
  return Object.hasOwn(VALUE_LABEL[dimension], value) ? VALUE_LABEL[dimension][value] : value;
}

/** The present moment. A page of the back office is drawn for each request (it is never cached), so reading the clock there is what is meant. */
export function nowMs(): number {
  return Date.now();
}

const relative = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });

/** "à l'instant", "il y a 5 minutes", "hier": how long before `now` something happened, in French. */
export function agoLabel(then: Date, now: number): string {
  const seconds = Math.round((then.getTime() - now) / 1000);
  if (Math.abs(seconds) < 60) return "à l'instant";
  if (Math.abs(seconds) < 3600) return relative.format(Math.round(seconds / 60), "minute");
  if (Math.abs(seconds) < 86_400) return relative.format(Math.round(seconds / 3600), "hour");
  return relative.format(Math.round(seconds / 86_400), "day");
}
