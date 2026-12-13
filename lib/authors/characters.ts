import data from "../../data/character-images.json" with { type: "json" };
import { CHARACTER_IMAGE_ORIGIN } from "./character-origin.ts";

/**
 * The pictures of manga characters: a thumbnail that stays on AniList's server (nothing is copied to the site's bucket), with
 * the id of the character's AniList page, which is where the credit points. The file `data/character-images.json` is written by
 * `npm run characters:images` and is the single source of what the site shows.
 *
 * The artwork belongs to its rights holders. A holder who asks for a picture to go is obeyed by adding the AniList id of the
 * character to `removed` in the data file: the site stops showing it at once and the script never puts it back.
 */
export interface CharacterPicture {
  url: string;
  /** Size of the picture itself, so the page can reserve its room before it loads. */
  width: number;
  height: number;
}

export interface CharacterImage {
  /** The character on AniList (https://anilist.co/character/<id>). */
  anilist: number;
  /** The name AniList gives (its spelling can differ from the site's) and the title of the work it is best known for. */
  name: string;
  work: string | null;
  /** A small thumbnail for lists and a larger one for the character's own page. */
  medium: CharacterPicture;
  large: CharacterPicture;
}

export interface CharacterImages {
  characters: Record<string, CharacterImage>;
  removed: number[];
  /** Slugs the script never looks up: registered under the manga category but from a video game, a toy line or a web community, not from manga or anime. */
  skipped?: string[];
}

const URL_SHAPE = new RegExp(`^${CHARACTER_IMAGE_ORIGIN.replace(/[.]/g, "\\.")}/file/anilistcdn/character/(?:large|medium)/[A-Za-z0-9._-]+\\.(?:png|jpg|jpeg|webp)$`);

function isPicture(value: unknown): value is CharacterPicture {
  if (typeof value !== "object" || value === null) return false;
  const picture = value as Record<string, unknown>;
  return (
    typeof picture.url === "string" &&
    URL_SHAPE.test(picture.url) &&
    !picture.url.endsWith("/default.jpg") &&
    Number.isInteger(picture.width) &&
    (picture.width as number) > 0 &&
    Number.isInteger(picture.height) &&
    (picture.height as number) > 0
  );
}

/** Whether something read from the data file has the shape the site relies on. The address ends up in an `img`, the id in a link. */
export function isCharacterImage(value: unknown): value is CharacterImage {
  if (typeof value !== "object" || value === null) return false;
  const image = value as Record<string, unknown>;
  return (
    Number.isInteger(image.anilist) &&
    (image.anilist as number) > 0 &&
    typeof image.name === "string" &&
    image.name.length > 0 &&
    (image.work === null || typeof image.work === "string") &&
    isPicture(image.medium) &&
    isPicture(image.large)
  );
}

/** The picture of a character in a data set: none for a name that is not in it, one that is malformed, or a character whose picture was taken down. */
export function characterImageIn(images: CharacterImages, slug: string): CharacterImage | null {
  const found = Object.hasOwn(images.characters, slug) ? images.characters[slug] : undefined;
  if (found === undefined || !isCharacterImage(found)) return null;
  return images.removed.includes(found.anilist) ? null : found;
}

const IMAGES = data as unknown as CharacterImages;

/** The picture of a manga character, or null: most authors have none, and a page without one is complete. */
export function characterImageFor(slug: string): CharacterImage | null {
  return characterImageIn(IMAGES, slug);
}

/** The character's page on AniList, which is the credit of its picture. */
export function characterPageUrl(image: Pick<CharacterImage, "anilist">): string {
  return `https://anilist.co/character/${image.anilist}`;
}
