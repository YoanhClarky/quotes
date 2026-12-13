import { LOCALE_INFO, type Locale } from "../i18n/config.ts";

/** Words that follow a name without being part of it ("Martin Luther King Jr."): the initials are not taken from them. */
const SUFFIX = /^(?:jr|sr|ii|iii|iv|phd|md)\.?$/i;
const LETTER = /\p{L}/u;

function firstLetter(word: string): string {
  return Array.from(word).find((character) => LETTER.test(character)) ?? "";
}

/**
 * The letters of the monogram shown for an author who has no portrait: the first letter of the first and of the last word of
 * the name ("Jane Austen" is "JA", "Seneca" is "S"). A name with no spaces (Chinese, Japanese) gives its first character.
 * Nothing is made up: a name with no letter at all gives an empty string, and the monogram is then left blank.
 */
export function initialsOf(name: string, locale: Locale): string {
  const words = name
    .split(/\s+/u)
    .filter((word) => word !== "" && !SUFFIX.test(word))
    .map(firstLetter)
    .filter(Boolean);
  if (words.length === 0) return "";
  const letters = words.length === 1 ? words[0]! : `${words[0]}${words[words.length - 1]}`;
  return letters.toLocaleUpperCase(LOCALE_INFO[locale].intl);
}
