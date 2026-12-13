import data from "../../data/author-portraits.json" with { type: "json" };
import { PORTRAIT_ORIGIN } from "./portrait-origin.ts";

/**
 * The portraits of authors: which picture, where it is kept, whose it is and under what licence. The file
 * `data/author-portraits.json` is written by `npm run authors:images -- --publish` (which also uploads the pictures) and is the
 * single source of what the site shows. A character is never in it, nor anybody who is alive.
 */
export type PortraitLicenceKind = "public-domain" | "cc-by" | "cc-by-sa";

export interface Portrait {
  /** Where the picture is in the bucket, with a short hash of its bytes so that a changed picture is a new address: "authors/jane-austen-3f2a9c1d.jpg". */
  key: string;
  /** Size of the picture itself, so the page can reserve its room before it loads. */
  width: number;
  height: number;
  /** The person on Wikidata ("Q36322") and the title of their English Wikipedia page. */
  wikidata: string;
  wikipedia: string | null;
  /** The Wikimedia Commons file the thumbnail comes from, and its page, where the licence and history are. */
  file: string;
  page: string;
  licence: { kind: PortraitLicenceKind; label: string; url: string | null };
  /** Who to name: the author of the picture, as Commons gives it. Null when it names nobody. */
  credit: string | null;
  sha256: string;
  /**
   * A small square copy of the picture for lists, a few kilobytes instead of tens (a page of fifty authors would
   * otherwise load fifty full thumbnails). `source` is the sha256 of the picture it was cut from, so a replaced picture
   * is known to need a new one.
   */
  avatar?: { key: string; width: number; height: number; source: string };
}

const PORTRAITS = (data as unknown as { portraits: Record<string, Portrait> }).portraits;

const KEY = /^authors\/[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{8}\.(?:jpg|png)$/;
const AVATAR_KEY = /^authors\/[a-z0-9]+(?:-[a-z0-9]+)*-avatar-[0-9a-f]{8}\.jpg$/;
const KINDS: readonly string[] = ["public-domain", "cc-by", "cc-by-sa"];

function isAvatar(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const avatar = value as Record<string, unknown>;
  return (
    typeof avatar.key === "string" &&
    AVATAR_KEY.test(avatar.key) &&
    Number.isInteger(avatar.width) &&
    (avatar.width as number) > 0 &&
    Number.isInteger(avatar.height) &&
    (avatar.height as number) > 0 &&
    typeof avatar.source === "string" &&
    /^[0-9a-f]{64}$/.test(avatar.source)
  );
}

/** Whether something read from the data file has the shape the site relies on. The address ends up in an `img`, the page in a link. */
export function isPortrait(value: unknown): value is Portrait {
  if (typeof value !== "object" || value === null) return false;
  const portrait = value as Record<string, unknown>;
  const licence = portrait.licence as Record<string, unknown> | undefined;
  return (
    typeof portrait.key === "string" &&
    KEY.test(portrait.key) &&
    Number.isInteger(portrait.width) &&
    (portrait.width as number) > 0 &&
    Number.isInteger(portrait.height) &&
    (portrait.height as number) > 0 &&
    typeof portrait.wikidata === "string" &&
    /^Q[0-9]+$/.test(portrait.wikidata) &&
    (portrait.wikipedia === null || typeof portrait.wikipedia === "string") &&
    typeof portrait.file === "string" &&
    portrait.file.length > 0 &&
    typeof portrait.page === "string" &&
    portrait.page.startsWith("https://commons.wikimedia.org/wiki/File:") &&
    typeof licence === "object" &&
    licence !== null &&
    typeof licence.kind === "string" &&
    KINDS.includes(licence.kind) &&
    typeof licence.label === "string" &&
    (licence.url === null || (typeof licence.url === "string" && licence.url.startsWith("https://"))) &&
    (portrait.credit === null || typeof portrait.credit === "string") &&
    typeof portrait.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(portrait.sha256) &&
    (portrait.avatar === undefined || isAvatar(portrait.avatar))
  );
}

/** The portrait of an author, or null: most authors have none, and a page without one is complete. */
export function portraitFor(slug: string): Portrait | null {
  const found = Object.hasOwn(PORTRAITS, slug) ? PORTRAITS[slug] : undefined;
  return found !== undefined && isPortrait(found) ? found : null;
}

export function portraitUrl(portrait: Pick<Portrait, "key">): string {
  return `${PORTRAIT_ORIGIN}/${portrait.key}`;
}

/**
 * The address of the small square picture for lists: the avatar when there is one (and it was cut from this very
 * picture), else the picture itself, which is right but heavier.
 */
export function avatarUrl(portrait: Pick<Portrait, "key" | "sha256" | "avatar">): string {
  return portrait.avatar !== undefined && portrait.avatar.source === portrait.sha256 ? `${PORTRAIT_ORIGIN}/${portrait.avatar.key}` : portraitUrl(portrait);
}

/** The names a credit may carry that name nobody: they are left out rather than shown. */
const ANONYMOUS = /^(?:unknown|unknown author|anonymous|author unknown|not given)$/i;

export function portraitCreditName(portrait: Pick<Portrait, "credit">): string | null {
  const credit = portrait.credit?.trim() ?? "";
  return credit === "" || ANONYMOUS.test(credit) ? null : credit;
}

/** What a search engine is told about the person: their Wikipedia and Wikidata pages, which is how it knows which Seneca this is. */
export function portraitSameAs(portrait: Pick<Portrait, "wikidata" | "wikipedia">): string[] {
  return [
    ...(portrait.wikipedia ? [`https://en.wikipedia.org/wiki/${encodeURIComponent(portrait.wikipedia.replace(/ /g, "_"))}`] : []),
    `https://www.wikidata.org/wiki/${portrait.wikidata}`,
  ];
}
