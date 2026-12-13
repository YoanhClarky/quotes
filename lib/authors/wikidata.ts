/**
 * Finding the right person on Wikidata for an author of the catalogue, and deciding whether the picture Wikidata points to can
 * be shown. Pure functions only (no network), so they are tested; scripts/author-images.ts does the downloading.
 *
 * Why so careful: a name alone is not enough ("Seneca" is two people, "John Locke" is several), and a picture on Wikimedia
 * Commons is free only under some licences. So a person is accepted when the birth and death years agree with ours, only
 * deceased people are kept, and only public domain, CC0, CC BY and CC BY-SA pictures pass.
 */

/** The years of an author as the catalogue writes them ("c. 4 BC to AD 65", "1912–1987", "1934 to present", "Dates not recorded"). */
export interface OurYears {
  born: number | null;
  died: number | null;
  /** "to present": the catalogue says the person is alive. */
  living: boolean;
  circa: boolean;
  /** "6th century BCE": only a span of years, negative for BC. */
  century: { from: number; to: number } | null;
  /** At least one usable date. */
  known: boolean;
}

const NO_YEARS: OurYears = { born: null, died: null, living: false, circa: false, century: null, known: false };

interface Part {
  year: number | null;
  /** Written with a BC marker (BC, BCE) or an AD marker (AD, CE); null when the text does not say. */
  era: "bc" | "ad" | null;
  present: boolean;
  circa: boolean;
}

function parsePart(text: string): Part | null {
  if (/\b(?:present|now|living)\b/i.test(text)) return { year: null, era: null, present: true, circa: false };
  const number = /(\d{1,4})/.exec(text);
  if (number === null) return null;
  const era = /\b(?:BCE|BC)\b/i.test(text) ? "bc" : /\b(?:CE|AD)\b/i.test(text) ? "ad" : null;
  return { year: Number(number[1]), era, present: false, circa: /\b(?:c|ca|circa)\b\.?/i.test(text) };
}

export function parseOurYears(text: string): OurYears {
  const source = text.trim();
  if (source === "" || /dates not recorded|unknown|fictional|mythological/i.test(source)) return NO_YEARS;

  const century = /(\d{1,2})(?:st|nd|rd|th)\s+century\s*(BCE|BC|CE|AD)?/i.exec(source);
  if (century !== null) {
    const n = Number(century[1]);
    const bc = /^BC/i.test(century[2] ?? "");
    const range = bc ? { from: -n * 100, to: -(n - 1) * 100 - 1 } : { from: (n - 1) * 100 + 1, to: n * 100 };
    return { ...NO_YEARS, circa: true, century: range, known: true };
  }

  const parts = source
    .split(/\s+to\s+|\s*[–—-]\s*/)
    .map(parsePart)
    .filter((part): part is Part => part !== null);
  if (parts.length === 0) return NO_YEARS;

  // "c. 1507 to 1458 BC": the marker at the end belongs to both years.
  if (parts.length === 2 && parts[0].era === null && parts[1].era === "bc" && (parts[0].year ?? 0) >= (parts[1].year ?? 0)) {
    parts[0].era = "bc";
  }
  const signed = (part: Part | undefined): number | null =>
    part === undefined || part.year === null ? null : part.era === "bc" ? -part.year : part.year;

  const second = parts[1];
  return {
    born: signed(parts[0]),
    died: signed(second),
    living: second?.present === true,
    circa: parts.some((part) => part.circa),
    century: null,
    known: signed(parts[0]) !== null || signed(second) !== null,
  };
}

/** A date of Wikidata: the year, and how precise the date is (9 = year, 8 = decade, 7 = century, 6 = millennium). */
export interface WikidataDate {
  year: number;
  precision: number;
}

/** "+1775-12-16T00:00:00Z" → 1775; "-0004-00-00T00:00:00Z" → -4. */
export function wikidataYear(time: string): number | null {
  const match = /^([+-])(\d{1,11})-/.exec(time);
  if (match === null) return null;
  const year = Number(match[2]);
  return match[1] === "-" ? -year : year;
}

export interface Candidate {
  id: string;
  label: string;
  description: string;
  /** Instance of "human" (Q5). */
  human: boolean;
  born: WikidataDate | null;
  died: WikidataDate | null;
  /** How many Wikimedia sites have a page on this entity: a fair measure of who the famous one is. */
  sitelinks: number;
  /** Title of the English Wikipedia page, when there is one. */
  enwiki: string | null;
  /** How the search matched: on the label or on an alias. */
  matchedOn: "label" | "alias" | null;
}

/** How many years apart two dates may be and still be the same date: wide for approximate and ancient dates. */
function tolerance(ours: OurYears, year: number, precision: number): number {
  let allowed = 1;
  if (ours.circa || year < 500) allowed = 10;
  if (precision <= 8) allowed = Math.max(allowed, 10);
  if (precision <= 7) allowed = Math.max(allowed, 100);
  if (precision <= 6) allowed = Math.max(allowed, 1000);
  return allowed;
}

export type DatesVerdict = "agree" | "disagree" | "unknown";

/** Do our years and the candidate's agree? "unknown" when there is nothing to compare. */
export function datesAgree(ours: OurYears, candidate: Candidate): DatesVerdict {
  if (ours.living && candidate.died !== null) return "disagree";
  if (ours.century !== null) {
    const dates = [candidate.born, candidate.died].filter((date): date is WikidataDate => date !== null);
    if (dates.length === 0) return "unknown";
    return dates.every((date) => date.year >= ours.century!.from - 50 && date.year <= ours.century!.to + 50) ? "agree" : "disagree";
  }
  let compared = 0;
  const pairs: Array<[number | null, WikidataDate | null]> = [
    [ours.born, candidate.born],
    [ours.died, candidate.died],
  ];
  for (const [ourYear, theirs] of pairs) {
    if (ourYear === null || theirs === null) continue;
    compared += 1;
    if (Math.abs(ourYear - theirs.year) > tolerance(ours, ourYear, theirs.precision)) return "disagree";
  }
  return compared > 0 ? "agree" : "unknown";
}

/** Lower case, without accents or punctuation: "Séneca" and "seneca" are the same name. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type MatchStatus =
  /** One human whose years agree with ours. */
  | "matched"
  /** Several humans agree; the best known was taken. A person should look. */
  | "ambiguous"
  /** We have no years to check: the best known human with exactly this name was taken. A person should look. */
  | "unverified"
  /** We have years and nobody agrees. */
  | "doubtful";

export interface Pick {
  status: MatchStatus;
  pick: Candidate | null;
  /** The other humans that were considered, best known first. */
  alternatives: Candidate[];
}

const bySitelinks = (a: Candidate, b: Candidate): number => b.sitelinks - a.sitelinks;

export function pickCandidate(ours: OurYears, name: string, candidates: readonly Candidate[]): Pick {
  const humans = candidates.filter((candidate) => candidate.human);
  const wanted = normalizeName(name);

  if (ours.known) {
    const agreeing = humans.filter((candidate) => datesAgree(ours, candidate) === "agree").sort(bySitelinks);
    if (agreeing.length === 0) return { status: "doubtful", pick: null, alternatives: [...humans].sort(bySitelinks) };
    // Several people can share dates only by chance; when the name also differs, prefer the one named like ours.
    const named = agreeing.filter((candidate) => normalizeName(candidate.label) === wanted);
    const best = (named.length > 0 ? named : agreeing)[0];
    return {
      status: agreeing.length === 1 ? "matched" : "ambiguous",
      pick: best,
      alternatives: humans.filter((candidate) => candidate.id !== best.id).sort(bySitelinks),
    };
  }

  const exact = humans.filter((candidate) => normalizeName(candidate.label) === wanted).sort(bySitelinks);
  if (exact.length === 0) return { status: "doubtful", pick: null, alternatives: [...humans].sort(bySitelinks) };
  return {
    status: exact.length === 1 ? "unverified" : "ambiguous",
    pick: exact[0],
    alternatives: humans.filter((candidate) => candidate.id !== exact[0].id).sort(bySitelinks),
  };
}

/** Only deceased people: Wikidata gives a death date, or our own years do (ancient figures often have none on Wikidata). */
export function isDeceased(ours: OurYears, candidate: Candidate): boolean {
  if (ours.living) return false;
  return candidate.died !== null || ours.died !== null || ours.century !== null;
}

/** One field of the metadata Commons gives for a file: { value: "...", ... }. */
export type CommonsMetadata = Record<string, { value?: unknown } | undefined>;

export type LicenseKind = "public-domain" | "cc-by" | "cc-by-sa";

export interface LicenseVerdict {
  ok: boolean;
  kind: LicenseKind | null;
  /** As Commons names it: "Public domain", "CC BY-SA 4.0". */
  label: string;
  url: string | null;
  /** The licence asks for the author to be named. */
  attribution: boolean;
  /** Why it was refused; null when it is fine. */
  reason: string | null;
}

function field(metadata: CommonsMetadata, name: string): string {
  const value = metadata[name]?.value;
  return typeof value === "string" ? value.trim() : "";
}

/** Commons still gives "http://creativecommons.org/..." for many licences; the site links to the https address of the same page. */
export function secureLicenceUrl(url: string): string | null {
  if (url === "") return null;
  return url.replace(/^http:\/\/(?=(?:www\.)?creativecommons\.org\/)/, "https://");
}

/** Public domain (including the Public Domain Mark an institution puts on what it owns), CC0, CC BY and CC BY-SA pass; anything else (non-commercial, no derivatives, GFDL alone, unknown) is refused. */
export function licenseVerdict(metadata: CommonsMetadata | undefined): LicenseVerdict {
  const data = metadata ?? {};
  const code = (field(data, "License") || field(data, "LicenseShortName")).toLowerCase();
  const label = field(data, "LicenseShortName") || field(data, "License") || "unknown";
  const url = secureLicenceUrl(field(data, "LicenseUrl"));
  const refuse = (reason: string): LicenseVerdict => ({ ok: false, kind: null, label, url, attribution: false, reason });

  if (field(data, "NonFree").toLowerCase() === "true") return refuse("marked non-free");
  if (code === "") return refuse("no licence in the metadata");
  if (/(^|[-\s])n[cd]([-\s]|$)|noncommercial|no derivatives|fair use|gfdl\s*$/.test(code)) return refuse(`licence not accepted (${label})`);
  if (/^(?:pd|pdm|cc0|cc-zero)\b|^public domain|^pd-/.test(code)) return { ok: true, kind: "public-domain", label, url, attribution: false, reason: null };
  if (/^cc-by-sa-\d/.test(code) || /^cc by-sa \d/.test(code)) return { ok: true, kind: "cc-by-sa", label, url, attribution: true, reason: null };
  if (/^cc-by-\d/.test(code) || /^cc by \d/.test(code)) return { ok: true, kind: "cc-by", label, url, attribution: true, reason: null };
  return refuse(`licence not accepted (${label})`);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** The credit of a file is HTML on Commons: tags dropped, entities decoded, spaces collapsed, cut to a sane length. */
export function plainCredit(html: string, limit = 160): string | null {
  const text = html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] === "#") {
        const point = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isInteger(point) && point > 0 && point < 0x110000 ? String.fromCodePoint(point) : "";
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
  if (text === "") return null;
  // Commons often writes a name twice in a row ("Unknown authorUnknown author"): one copy is kept.
  const half = text.length / 2;
  const once = Number.isInteger(half) && text.slice(0, half) === text.slice(half) ? text.slice(0, half) : text;
  return once.length > limit ? `${once.slice(0, limit - 1).trimEnd()}…` : once;
}

/** A file name as Wikidata gives it: no path, no control characters. Anything else could be turned into another address. */
export function isSafeCommonsFileName(name: string): boolean {
  return name.length > 0 && name.length <= 240 && !/[\\/\u0000-\u001f\u007f]/.test(name) && !/^\.+$/.test(name);
}

/** The first bytes of a picture: JPEG or PNG only, which is all Commons thumbnails are. */
export function pictureKind(bytes: Uint8Array): "jpg" | "png" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte)) return "png";
  return null;
}

/** The width and height written in the first bytes of a JPEG or PNG, which is all the page needs to reserve the room before it loads. */
export function pictureSize(bytes: Uint8Array): { width: number; height: number } | null {
  const kind = pictureKind(bytes);
  if (kind === "png") {
    if (bytes.length < 24) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const size = { width: view.getUint32(16), height: view.getUint32(20) };
    return size.width > 0 && size.height > 0 ? size : null;
  }
  if (kind !== "jpg") return null;

  // A JPEG is a run of segments: 0xFF, a marker, a length. The frame header (SOF) holds the size.
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) {
      at += 1;
      continue;
    }
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    const isFrameHeader = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrameHeader) {
      const size = { height: (bytes[at + 5] << 8) | bytes[at + 6], width: (bytes[at + 7] << 8) | bytes[at + 8] };
      return size.width > 0 && size.height > 0 ? size : null;
    }
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
}

export interface DisplayCredit {
  /** What to print after "Image:", or null to print no name. */
  credit: string | null;
  /** False when the licence asks for a name but the credit Commons gives is not fit to print (a web address, a cut sentence). */
  usable: boolean;
}

/**
 * The credit as the page prints it. Public domain asks for no name: one is kept only when it is short and clean, so that a line
 * of Commons boilerplate never ends up under a portrait. A licence that does ask for a name keeps what Commons gives, with the
 * doubled "UnknownUnknown" cleaned up, and is not usable when that is a web address or a sentence cut short.
 */
export function displayCredit(credit: string | null, kind: LicenseKind | null): DisplayCredit {
  // Commons packs several things into one line: "Bundesarchiv, Bild 183 / UnknownUnknown / CC-BY-SA 3.0" (the licence is printed
  // next to it already) and "I, Calidius" for a picture its author made.
  const cleaned = (credit ?? "")
    .replace(/(Unknown(?: author)?)\1/gi, "$1")
    .split(/\s+\/\s+/)
    .filter((part) => !/^(?:unknown(?: author)?|cc[- ]?(?:by|0|zero)\b.*)$/i.test(part.trim()))
    .join(", ")
    .replace(/^I,\s+/, "")
    .replace(/^unknown(?: author)?\s*[;,]\s*/i, "")
    .trim();
  const nobody = cleaned === "" || /^(?:unknown|unknown author|anonymous|author unknown|not given)$/i.test(cleaned);
  const messy = /https?:\/\/|\[|…|\.(?:jpe?g|png)\b/i.test(cleaned) || cleaned.length > 100;
  if (kind === "public-domain") return { credit: nobody || messy || cleaned.length > 70 ? null : cleaned, usable: true };
  if (nobody || messy) return { credit: null, usable: false };
  return { credit: cleaned, usable: true };
}
