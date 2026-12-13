/**
 * The rules for telling which AniList character is the one the catalogue means, used by `npm run characters:images`. AniList
 * spells names its own way ("Gokuu Son", "Neji Hyuuga", "Zoro Roronoa"), so a search by the site's name finds the right
 * character in most cases but not all, and a name alone is not enough: "Sai", "L" and "Nami" are names of many characters.
 * A match needs a name that fits and a work that the catalogue's description also names. Anything less is shown to a person.
 */
export interface AnilistCandidate {
  id: number;
  /** The names AniList gives: the full one and the alternatives. */
  names: string[];
  /** The titles of the works the character is in (English, else romaji), the most popular first. */
  works: string[];
  favourites: number;
}

/** Lower case, no accents, letters and digits only: "Hinata Hyūga" and "hinata hyuga" are the same name. */
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** How well a name fits another, from 0 to 1: the share of their words that they have in common, 0.9 at least when one holds all the words of the other. */
export function nameScore(wanted: string, names: readonly string[]): number {
  const ours = fold(wanted).split(" ").filter(Boolean);
  if (ours.length === 0) return 0;
  let best = 0;
  for (const name of names) {
    const theirs = fold(name).split(" ").filter(Boolean);
    if (theirs.length === 0) continue;
    const common = ours.filter((word) => theirs.includes(word)).length;
    let score = common / Math.max(ours.length, theirs.length);
    if (common === ours.length || common === theirs.length) score = Math.max(score, 0.9);
    best = Math.max(best, score);
  }
  return best;
}

const FILLER = new Set(["the", "of", "and", "an", "in", "to", "for", "by", "on", "manga", "anime", "series", "from", "with", "his", "her", "its", "who", "that"]);

/** Whether the description of the character in the catalogue names the work, by its whole title or by a distinctive word of it. */
export function describesWork(description: string, work: string): boolean {
  const text = ` ${fold(description)} `;
  const title = fold(work);
  if (title === "") return false;
  if (text.includes(` ${title} `)) return true;
  const words = title.split(" ").filter((word) => word.length > 3 && !FILLER.has(word));
  return words.length > 0 && words.some((word) => word.length > 5 && text.includes(` ${word} `));
}

export interface Chosen {
  candidate: AnilistCandidate;
  score: number;
}

/** The candidate that fits both the name and the work, the best name first and the most loved among equals; null when none does. */
export function chooseCandidate(name: string, description: string, candidates: readonly AnilistCandidate[]): Chosen | null {
  const fitting = candidates
    .map((candidate) => ({ candidate, score: nameScore(name, candidate.names) }))
    .filter(({ candidate, score }) => score >= 0.9 && candidate.works.some((work) => describesWork(description, work)))
    .sort((a, b) => b.score - a.score || b.candidate.favourites - a.candidate.favourites);
  return fitting[0] ?? null;
}
