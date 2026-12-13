import { readdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

import { chooseCandidate, type AnilistCandidate } from "../lib/authors/anilist.ts";
import { isCharacterImage, type CharacterImage, type CharacterImages, type CharacterPicture } from "../lib/authors/characters.ts";

// Finds the AniList picture of each manga character of the catalogue and writes data/character-images.json. Nothing is copied:
// the file holds the address of AniList's thumbnail, and the browser loads it from there. Needs the network and nothing else
// (no database, no key). AniList asks for at most 90 requests a minute; this does about 50 and waits when told to.
//
//   npm run characters:images                      (the characters that have no picture yet: finds, prints what needs a person)
//   npm run characters:images -- --id=slug=40       (use this AniList character for this slug, whatever the search says)
//   npm run characters:images -- --ids-file=ids.json   (the same for many: {"slug": 40, ...})
//   npm run characters:images -- --refresh          (look up every character again)
//   npm run characters:images -- --dry-run          (write nothing)
//
// A character is only taken when its name fits and the work AniList lists for it is one the catalogue's description names; the
// others are printed with what AniList found, to be checked by eye and set with --id. A character whose id is in `removed` in the
// data file is never fetched again: that is how a rights holder's request is honoured. A slug in `skipped` is never looked up (a
// video-game or toy character that the catalogue files under manga): --id=slug=... still sets it.
const USAGE = "Usage: npm run characters:images -- [--id=slug=anilistId]... [--ids-file=file.json] [--refresh] [--dry-run]";
const FILE = "data/character-images.json";
const USER_AGENT = "character-lookup/1.0 (script that finds character thumbnails)";

const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}
const dryRun = args.includes("--dry-run");
const refresh = args.includes("--refresh");
const forced = new Map<string, number>();
for (const arg of args.filter((value) => value.startsWith("--id="))) {
  const [slug, id] = arg.slice("--id=".length).split("=");
  if (!slug || !/^\d+$/.test(id ?? "")) throw new Error(`Bad ${arg}. ${USAGE}`);
  forced.set(slug, Number(id));
}
const idsFile = args.find((value) => value.startsWith("--ids-file="))?.slice("--ids-file=".length);
if (idsFile) for (const [slug, id] of Object.entries(JSON.parse(await readFile(idsFile, "utf8")) as Record<string, number>)) forced.set(slug, id);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface RawCharacter {
  id: number;
  name: { full: string | null; alternative: string[] | null };
  image: { large: string | null; medium: string | null };
  favourites: number | null;
  media: { nodes: Array<{ title: { english: string | null; romaji: string | null } }> };
}

const FIELDS = "id name { full alternative } image { large medium } favourites media(perPage: 8, sort: POPULARITY_DESC) { nodes { title { english romaji } } }";

/** One request to AniList, politely: it waits as long as AniList says when it is asked to slow down, and gives up after a few tries. */
async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(1100);
    const response = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429) {
      await sleep((Number(response.headers.get("retry-after") ?? 30) + 1) * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`AniList answered ${response.status}`);
    return ((await response.json()) as { data: T }).data;
  }
  throw new Error("AniList kept asking to slow down");
}

const toCandidate = (raw: RawCharacter): AnilistCandidate => ({
  id: raw.id,
  names: [raw.name.full ?? "", ...(raw.name.alternative ?? [])].filter(Boolean),
  works: raw.media.nodes.map((node) => node.title.english ?? node.title.romaji ?? "").filter(Boolean),
  favourites: raw.favourites ?? 0,
});

async function search(term: string): Promise<RawCharacter[]> {
  const data = await graphql<{ Page: { characters: RawCharacter[] } }>(
    `query ($search: String) { Page(perPage: 10) { characters(search: $search, sort: SEARCH_MATCH) { ${FIELDS} } } }`,
    { search: term },
  );
  return data.Page.characters;
}

async function byId(id: number): Promise<RawCharacter | null> {
  const data = await graphql<{ Character: RawCharacter | null }>(`query ($id: Int) { Character(id: $id) { ${FIELDS} } }`, { id });
  return data.Character;
}

/** The size of a picture, read from the picture itself (it is downloaded to be measured and not kept). */
async function measure(url: string): Promise<CharacterPicture> {
  const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const { width, height } = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
  if (!width || !height) throw new Error(`${url} is not a picture`);
  return { url, width, height };
}

async function imageFor(raw: RawCharacter): Promise<CharacterImage | null> {
  const { large, medium } = raw.image;
  if (!large || !medium || large.endsWith("/default.jpg")) return null; // AniList has no picture for this one
  return {
    anilist: raw.id,
    name: raw.name.full ?? "",
    work: raw.media.nodes[0]?.title.english ?? raw.media.nodes[0]?.title.romaji ?? null,
    medium: await measure(medium),
    large: await measure(large),
  };
}

interface Registered {
  slug: string;
  name: string;
  description: string;
}

/** The manga characters of the catalogue (the authors whose category is manga), with the English words that describe them. */
async function mangaCharacters(): Promise<Registered[]> {
  const found = new Map<string, Registered>();
  const take = (author: { slug: string; name?: { en?: string }; description?: { en?: string }; category?: string }) => {
    if (author.category === "manga") found.set(author.slug, { slug: author.slug, name: author.name?.en ?? author.slug, description: author.description?.en ?? "" });
  };
  const base = JSON.parse(await readFile("data/catalogue-authors.v1.json", "utf8"));
  for (const author of Array.isArray(base) ? base : (base.authors ?? [])) take(author);
  for (const file of (await readdir("data")).filter((name) => /^catalogue-quotes\.v\d+\.json$/.test(name)).sort()) {
    for (const author of JSON.parse(await readFile(`data/${file}`, "utf8")).authors ?? []) take(author);
  }
  return [...found.values()];
}

let current: CharacterImages = { characters: {}, removed: [] };
try {
  current = JSON.parse(await readFile(FILE, "utf8")) as CharacterImages;
} catch {
  // no file yet: the first run creates it
}
const removed = new Set(current.removed ?? []);
const skipped = new Set(current.skipped ?? []);
const next: CharacterImages = { characters: { ...current.characters }, removed: [...removed] };

const everyone = await mangaCharacters();
const slugs = new Set(everyone.map((author) => author.slug));
for (const slug of forced.keys()) if (!slugs.has(slug)) throw new Error(`${slug} is not a manga character of the catalogue`);

let added = 0;
const toCheck: string[] = [];
const missing: string[] = [];
for (const author of everyone) {
  if (skipped.has(author.slug) && !forced.has(author.slug)) continue;
  const known = next.characters[author.slug];
  const wantedId = forced.get(author.slug);
  if (wantedId === undefined && known !== undefined && !refresh) continue;
  if (wantedId !== undefined && removed.has(wantedId)) {
    console.log(`SKIP ${author.slug}: AniList character ${wantedId} was taken down`);
    continue;
  }

  let raw: RawCharacter | null = null;
  if (wantedId !== undefined) {
    raw = await byId(wantedId);
  } else {
    const term = author.name.replace(/\(.*?\)/g, "").replace(/["]/g, "").trim();
    const candidates = await search(term);
    const chosen = chooseCandidate(term, author.description, candidates.map(toCandidate));
    raw = chosen ? (candidates.find((candidate) => candidate.id === chosen.candidate.id) ?? null) : null;
    if (raw === null) {
      toCheck.push(`${author.slug} (${term}): ${candidates.slice(0, 3).map((candidate) => `${candidate.id} ${candidate.name.full} [${candidate.media.nodes[0]?.title.english ?? candidate.media.nodes[0]?.title.romaji ?? "?"}]`).join("; ") || "nothing found"}`);
      continue;
    }
  }
  if (raw === null || removed.has(raw.id)) {
    missing.push(author.slug);
    continue;
  }
  const image = await imageFor(raw);
  if (image === null || !isCharacterImage(image)) {
    missing.push(author.slug);
    continue;
  }
  next.characters[author.slug] = image;
  added++;
  console.log(`OK   ${author.slug}: ${image.anilist} ${image.name} [${image.work ?? "?"}] ${image.medium.width}x${image.medium.height} / ${image.large.width}x${image.large.height}`);
}
for (const slug of Object.keys(next.characters)) if (!slugs.has(slug)) delete next.characters[slug];

const ordered: CharacterImages = {
  removed: [...removed].sort((a, b) => a - b),
  skipped: [...skipped].sort(),
  characters: Object.fromEntries(Object.entries(next.characters).sort(([a], [b]) => a.localeCompare(b))),
};
if (!dryRun) await writeFile(FILE, `${JSON.stringify(ordered, null, 2)}\n`);

console.log(`\n${added} pictures ${dryRun ? "found (nothing written)" : "written"}; ${Object.keys(ordered.characters).length} characters have one in all.`);
if (toCheck.length > 0) console.log(`\nNeed a person (set with --id=slug=anilistId):\n${toCheck.map((line) => `  ${line}`).join("\n")}`);
if (missing.length > 0) console.log(`\nAniList has no picture for: ${missing.join(", ")}`);
