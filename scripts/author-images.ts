import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import nextEnv from "@next/env";

import { isPortrait, type Portrait } from "../lib/authors/portraits.ts";
import { headObject, putObject, s3ConfigFromEnv } from "../lib/storage/s3.ts";
import { isCharacterCategory, type AuthorCategory } from "../lib/quotes/types.ts";
import {
  displayCredit,
  isDeceased,
  isSafeCommonsFileName,
  licenseVerdict,
  parseOurYears,
  pickCandidate,
  pictureKind,
  pictureSize,
  plainCredit,
  secureLicenceUrl,
  wikidataYear,
  type Candidate,
  type CommonsMetadata,
  type LicenseVerdict,
  type MatchStatus,
  type WikidataDate,
} from "../lib/authors/wikidata.ts";

// Looks up a portrait for authors of the catalogue on Wikidata and Wikimedia Commons, and writes what it found to a folder you can
// open and check: the thumbnails, report.json and index.html (a contact sheet with the licence and credit of every picture).
// It touches no database and no site file.
//
//   npm run authors:images -- --authors seneca,jane-austen,mark-twain
//   npm run authors:images -- --all                       (every author that has a quote in data/catalogue-quotes.v*.json)
//   npm run authors:images -- --authors seneca --out some-folder
//   npm run authors:images -- --publish [--approve-unverified] [--approve slug,slug] [--reject slug,slug]
//
// --publish takes report.json and the thumbnails of the last run, uploads them to the public folder of the S3 bucket and writes
// data/author-portraits.json, which is what the site reads (then `npm run authors:avatars` cuts the small pictures for the lists). A match that was not checked against years (the catalogue has none
// for the author) or that was ambiguous is left out until you approve it, after looking at index.html.
//
// Rules: people only (no fictional, manga, comics or mythological characters), deceased only, years must agree with Wikidata when
// we have them, and only public domain, CC0, CC BY and CC BY-SA pictures are kept.
const USAGE = "Usage: npm run authors:images -- (--authors slug,slug,... | --all | --publish [--approve-unverified] [--approve slug,...] [--reject slug,...]) [--out folder]";
const DATA_FILE = "data/author-portraits.json";

const USER_AGENT = "portrait-lookup/1.0 (script that looks up freely licensed author portraits)";
/** Where Commons keeps its files: the original (upload) and the scaled copies (thumb). Nothing else is downloaded. */
const MEDIA_HOSTS: ReadonlySet<string> = new Set(["upload.wikimedia.org", "thumb.wikimedia.org"]);
const THUMBNAIL_WIDTHS = [500, 330, 250];
const MAX_THUMBNAIL_BYTES = 250_000;
/** Wikimedia refuses an anonymous client that goes fast: one request every 1.5 seconds stays well under it. */
const PAUSE_MS = 1500;

interface AuthorRecord {
  slug: string;
  name: string;
  years: string;
  category: AuthorCategory | null;
  quotes: number;
}

type Outcome =
  | "ok"
  | "skipped-character"
  | "skipped-not-deceased"
  | "doubtful"
  | "no-person-found"
  | "no-image"
  | "licence-refused"
  | "download-failed"
  | "error";

interface PictureInfo {
  file: string;
  commonsPage: string;
  width: number;
  height: number;
  thumbnail: string;
  thumbnailBytes: number;
  sha256: string;
  licence: LicenseVerdict;
  credit: string | null;
  restrictions: string | null;
}

interface Result {
  slug: string;
  name: string;
  years: string;
  category: AuthorCategory | null;
  outcome: Outcome;
  note: string;
  match: MatchStatus | null;
  wikidata: { id: string; label: string; description: string; enwiki: string | null; born: number | null; died: number | null } | null;
  alternatives: Array<{ id: string; label: string; description: string }>;
  picture: PictureInfo | null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A GET with a few tries: the services answer 429 and 5xx now and then. */
async function get(url: string): Promise<Response> {
  let last = "no answer";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await sleep(PAUSE_MS);
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json, image/*" }, signal: AbortSignal.timeout(45_000) });
      if (response.ok) return response;
      last = `HTTP ${response.status}`;
      if (response.status !== 429 && response.status < 500) break;
      // The services say how long to wait when they refuse; without it, wait longer each time.
      const asked = Number(response.headers.get("retry-after"));
      if (Number.isFinite(asked) && asked > 0) {
        await sleep(Math.min(asked, 120) * 1000);
        continue;
      }
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await sleep(5000 * 2 ** attempt);
  }
  throw new Error(`${last} for ${url.slice(0, 120)}`);
}

async function getJson<T>(url: string): Promise<T> {
  return (await (await get(url)).json()) as T;
}

const query = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams({ format: "json", ...params }).toString()}`;
const WIKIDATA = "https://www.wikidata.org/w/api.php";
const COMMONS = "https://commons.wikimedia.org/w/api.php";

// ---- the catalogue ----

async function loadAuthors(): Promise<AuthorRecord[]> {
  const meta = new Map<string, { name: string; years: string; category: AuthorCategory | null }>();
  const counts = new Map<string, number>();
  const remember = (author: { slug: string; name?: { en?: string }; years?: { en?: string }; category?: string }) => {
    meta.set(author.slug, {
      name: author.name?.en ?? author.slug,
      years: author.years?.en ?? "",
      category: (author.category ?? null) as AuthorCategory | null,
    });
  };

  const base = JSON.parse(await readFile("data/catalogue-authors.v1.json", "utf8"));
  for (const author of Array.isArray(base) ? base : (base.authors ?? [])) remember(author);
  for (const file of (await readdir("data")).filter((name) => /^catalogue-quotes\.v\d+\.json$/.test(name)).sort()) {
    const batch = JSON.parse(await readFile(join("data", file), "utf8"));
    for (const author of batch.authors ?? []) remember(author);
    for (const quote of batch.quotes ?? []) counts.set(quote.author, (counts.get(quote.author) ?? 0) + 1);
  }
  return [...meta.entries()].map(([slug, info]) => ({ slug, ...info, quotes: counts.get(slug) ?? 0 }));
}

// ---- Wikidata ----

interface Snak {
  mainsnak?: { snaktype?: string; datavalue?: { value?: unknown } };
  rank?: string;
}
interface Entity {
  id: string;
  labels?: { en?: { value: string } };
  descriptions?: { en?: { value: string } };
  claims?: Record<string, Snak[] | undefined>;
  sitelinks?: Record<string, { title: string }>;
}

/** The statements of a property, the preferred ones first, the deprecated ones never. */
function statements(entity: Entity, property: string): Snak[] {
  const all = (entity.claims?.[property] ?? []).filter((claim) => claim.rank !== "deprecated" && claim.mainsnak?.snaktype === "value");
  return [...all.filter((claim) => claim.rank === "preferred"), ...all.filter((claim) => claim.rank !== "preferred")];
}

function dateOf(entity: Entity, property: string): WikidataDate | null {
  const value = statements(entity, property)[0]?.mainsnak?.datavalue?.value as { time?: string; precision?: number } | undefined;
  const year = typeof value?.time === "string" ? wikidataYear(value.time) : null;
  return year === null ? null : { year, precision: typeof value?.precision === "number" ? value.precision : 9 };
}

function isHuman(entity: Entity): boolean {
  return statements(entity, "P31").some((claim) => (claim.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id === "Q5");
}

function imageFileOf(entity: Entity): string | null {
  const value = statements(entity, "P18")[0]?.mainsnak?.datavalue?.value;
  return typeof value === "string" && isSafeCommonsFileName(value) ? value : null;
}

async function findCandidates(name: string): Promise<{ candidates: Candidate[]; entities: Map<string, Entity> }> {
  const search = await getJson<{ search?: Array<{ id: string; match?: { type?: string } }> }>(
    query(WIKIDATA, { action: "wbsearchentities", search: name, language: "en", uselang: "en", type: "item", limit: "8" }),
  );
  const found = (search.search ?? []).filter((item) => /^Q[0-9]+$/.test(item.id));
  const entities = new Map<string, Entity>();
  if (found.length === 0) return { candidates: [], entities };

  const data = await getJson<{ entities?: Record<string, Entity> }>(
    query(WIKIDATA, { action: "wbgetentities", ids: found.map((item) => item.id).join("|"), props: "claims|labels|descriptions|sitelinks", languages: "en" }),
  );
  const candidates: Candidate[] = [];
  for (const item of found) {
    const entity = data.entities?.[item.id];
    if (entity === undefined) continue;
    entities.set(item.id, entity);
    candidates.push({
      id: item.id,
      label: entity.labels?.en?.value ?? "",
      description: entity.descriptions?.en?.value ?? "",
      human: isHuman(entity),
      born: dateOf(entity, "P569"),
      died: dateOf(entity, "P570"),
      sitelinks: Object.keys(entity.sitelinks ?? {}).length,
      enwiki: entity.sitelinks?.enwiki?.title ?? null,
      matchedOn: item.match?.type === "alias" ? "alias" : item.match?.type === "label" ? "label" : null,
    });
  }
  return { candidates, entities };
}

// ---- Commons ----

interface ImageInfo {
  thumburl?: string;
  descriptionurl?: string;
  width?: number;
  height?: number;
  extmetadata?: CommonsMetadata;
}

async function imageInfo(file: string, width: number): Promise<ImageInfo | null> {
  const data = await getJson<{ query?: { pages?: Array<{ missing?: boolean; imageinfo?: ImageInfo[] }> } }>(
    query(COMMONS, {
      action: "query",
      titles: `File:${file}`,
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: String(width),
      iiextmetadatalanguage: "en",
      formatversion: "2",
    }),
  );
  const page = data.query?.pages?.[0];
  return page === undefined || page.missing === true ? null : (page.imageinfo?.[0] ?? null);
}

function hostOf(address: string | undefined): string {
  try {
    return address === undefined ? "" : new URL(address).hostname;
  } catch {
    return "";
  }
}

/** The picture of a file: licence checked first, then a Commons thumbnail, kept only if it really is a small JPEG or PNG. */
async function fetchPicture(file: string, slug: string, outDir: string): Promise<{ picture: PictureInfo } | { outcome: Outcome; note: string }> {
  let info = await imageInfo(file, THUMBNAIL_WIDTHS[0]);
  if (info === null) return { outcome: "no-image", note: `File:${file} is not on Commons any more` };

  const licence = licenseVerdict(info.extmetadata);
  if (!licence.ok) return { outcome: "licence-refused", note: `${file}: ${licence.reason}` };

  for (const width of THUMBNAIL_WIDTHS) {
    if (width !== THUMBNAIL_WIDTHS[0]) info = (await imageInfo(file, width)) ?? info;
    if (!MEDIA_HOSTS.has(hostOf(info.thumburl))) return { outcome: "download-failed", note: `unexpected thumbnail address for ${file}` };
    const bytes = new Uint8Array(await (await get(info.thumburl!)).arrayBuffer());
    const kind = pictureKind(bytes);
    if (kind === null) return { outcome: "download-failed", note: `${file}: the thumbnail is not a JPEG or PNG` };
    if (bytes.length > MAX_THUMBNAIL_BYTES) continue;

    const thumbnail = `${slug}.${kind}`;
    await writeFile(join(outDir, thumbnail), bytes);
    const metadata = info.extmetadata ?? {};
    const restrictions = typeof metadata.Restrictions?.value === "string" && metadata.Restrictions.value.trim() !== "" ? metadata.Restrictions.value.trim() : null;
    // The name a licence asks for: the explicit attribution text, else the artist, else the credit line.
    const credit = [metadata.Attribution, metadata.Artist, metadata.Credit]
      .map((entry) => (typeof entry?.value === "string" ? plainCredit(entry.value) : null))
      .find((text) => text !== null) ?? null;
    if (licence.attribution && credit === null) {
      return { outcome: "licence-refused", note: `${file}: ${licence.label} asks for a credit and Commons gives none` };
    }
    return {
      picture: {
        file,
        commonsPage: hostOf(info.descriptionurl) === "commons.wikimedia.org" ? info.descriptionurl! : `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, "_"))}`,
        width: info.width ?? 0,
        height: info.height ?? 0,
        thumbnail,
        thumbnailBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        licence,
        credit,
        restrictions,
      },
    };
  }
  return { outcome: "download-failed", note: `${file}: thumbnails are over ${MAX_THUMBNAIL_BYTES} bytes` };
}

// ---- one author ----

async function lookUp(author: AuthorRecord, outDir: string): Promise<Result> {
  const base: Result = {
    slug: author.slug,
    name: author.name,
    years: author.years,
    category: author.category,
    outcome: "error",
    note: "",
    match: null,
    wikidata: null,
    alternatives: [],
    picture: null,
  };
  const finish = (outcome: Outcome, note: string, extra: Partial<Result> = {}): Result => ({ ...base, ...extra, outcome, note });

  if ((author.category !== null && isCharacterCategory(author.category)) || /fictional|mythological/i.test(author.years)) {
    return finish("skipped-character", "a character, not a person: no picture is used");
  }
  const ours = parseOurYears(author.years);
  if (ours.living) return finish("skipped-not-deceased", "the catalogue says this person is alive");

  const { candidates, entities } = await findCandidates(author.name);
  const choice = pickCandidate(ours, author.name, candidates);
  const alternatives = choice.alternatives.slice(0, 4).map(({ id, label, description }) => ({ id, label, description }));
  if (choice.pick === null) {
    return finish(candidates.length === 0 ? "no-person-found" : "doubtful", candidates.length === 0 ? "nothing on Wikidata" : "nobody on Wikidata has years that agree with ours", { alternatives });
  }

  const pick = choice.pick;
  const wikidata = {
    id: pick.id,
    label: pick.label,
    description: pick.description,
    enwiki: pick.enwiki,
    born: pick.born?.year ?? null,
    died: pick.died?.year ?? null,
  };
  const known = { match: choice.status, wikidata, alternatives };
  if (!isDeceased(ours, pick)) return finish("skipped-not-deceased", "nothing says this person has died", known);

  const file = imageFileOf(entities.get(pick.id)!);
  if (file === null) return finish("no-image", "Wikidata has no picture for this person", known);

  const fetched = await fetchPicture(file, author.slug, outDir);
  if ("picture" in fetched) return finish("ok", "", { ...known, picture: fetched.picture });
  return finish(fetched.outcome, fetched.note, known);
}

// ---- the contact sheet ----

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function card(result: Result): string {
  const flags = [result.outcome !== "ok" ? result.outcome : "", result.match === "ambiguous" || result.match === "unverified" ? `check: ${result.match}` : ""].filter(Boolean);
  const picture = result.picture;
  const lines = [
    `<h2>${escapeHtml(result.name)}</h2>`,
    `<p class="muted">${escapeHtml(result.slug)} · ${escapeHtml(result.category ?? "?")} · ${escapeHtml(result.years || "no years")}</p>`,
    flags.length > 0 ? `<p class="flag">${escapeHtml(flags.join(" / "))}</p>` : `<p class="good">ok</p>`,
  ];
  if (result.note) lines.push(`<p>${escapeHtml(result.note)}</p>`);
  if (result.wikidata) {
    const wd = result.wikidata;
    lines.push(
      `<p><a href="https://www.wikidata.org/wiki/${wd.id}">${wd.id}</a> ${escapeHtml(wd.label)} (${wd.born ?? "?"} to ${wd.died ?? "?"}): ${escapeHtml(wd.description || "no description")}` +
        (wd.enwiki ? ` · <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(wd.enwiki.replace(/ /g, "_"))}">Wikipedia</a>` : "") +
        `</p>`,
    );
  }
  if (picture) {
    lines.push(
      `<p>${escapeHtml(picture.licence.label)}${picture.licence.attribution ? " (credit required)" : ""} · ${picture.width}×${picture.height} · thumbnail ${Math.round(picture.thumbnailBytes / 1024)} KB</p>`,
      `<p>Credit: ${escapeHtml(picture.credit ?? "not given")} · <a href="${escapeHtml(picture.commonsPage)}">Commons file page</a></p>`,
    );
    if (picture.restrictions) lines.push(`<p class="flag">Commons restrictions: ${escapeHtml(picture.restrictions)}</p>`);
  }
  if (result.alternatives.length > 0) {
    lines.push(`<p class="muted">Others considered: ${result.alternatives.map((other) => `<a href="https://www.wikidata.org/wiki/${other.id}">${other.id}</a> ${escapeHtml(other.label)} (${escapeHtml(other.description || "no description")})`).join("; ")}</p>`);
  }
  const image = picture ? `<img src="${escapeHtml(picture.thumbnail)}" alt="${escapeHtml(result.name)}">` : `<div class="empty">${escapeHtml(initials(result.name))}</div>`;
  return `<article class="${result.outcome === "ok" && flags.length === 0 ? "ok" : "check"}">${image}<div>${lines.join("\n")}</div></article>`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toUpperCase() ?? "")
    .join("");
}

function sheet(results: Result[]): string {
  const counts = new Map<string, number>();
  for (const result of results) counts.set(result.outcome, (counts.get(result.outcome) ?? 0) + 1);
  const summary = [...counts.entries()].map(([outcome, count]) => `${outcome}: ${count}`).join(" · ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Author portraits, trial</title>
<style>
body{font:15px/1.45 system-ui,sans-serif;margin:24px;background:#faf8f4;color:#222}
article{display:flex;gap:16px;background:#fff;border:1px solid #ddd;border-left:6px solid #2b8a3e;border-radius:8px;padding:14px;margin:0 0 14px;max-width:900px}
article.check{border-left-color:#e67700}
img,.empty{width:180px;height:220px;object-fit:cover;border-radius:6px;flex:none;background:#eee}
.empty{display:flex;align-items:center;justify-content:center;font-size:48px;color:#888}
h2{margin:0 0 2px;font-size:20px}p{margin:4px 0}.muted{color:#666;font-size:13px}.flag{color:#c92a2a;font-weight:600}.good{color:#2b8a3e;font-weight:600}
</style></head><body>
<h1>Author portraits, trial</h1><p class="muted">${escapeHtml(summary)}</p>
${results.map(card).join("\n")}
</body></html>
`;
}

// ---- main ----

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

if (process.argv.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}

// ---- publishing ----

const listOption = (name: string): Set<string> =>
  new Set(
    (option(name) ?? "")
      .split(",")
      .map((slug) => slug.trim())
      .filter(Boolean),
  );

/** Uploads what the last run found (and you approved) and records it in data/author-portraits.json. */
async function publish(): Promise<void> {
  nextEnv.loadEnvConfig(process.cwd());
  const config = s3ConfigFromEnv();
  if (config === null) {
    console.log("AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must all be set in .env (npm run s3:check tests them).");
    process.exit(1);
  }
  const report = JSON.parse(await readFile(join(outDir, "report.json"), "utf8")) as Result[];
  const stored = JSON.parse(await readFile(DATA_FILE, "utf8")) as { version: number; portraits: Record<string, Portrait> };
  const approve = listOption("--approve");
  const reject = listOption("--reject");
  const approveUnverified = process.argv.includes("--approve-unverified");

  let uploaded = 0;
  let unchanged = 0;
  const waiting: string[] = [];
  const failed: string[] = [];
  const held: string[] = [];
  for (const result of report) {
    const { picture, wikidata } = result;
    if (result.outcome !== "ok" || picture === null || wikidata === null) continue;
    // A rejected portrait, or one whose credit cannot be printed, is taken out of the data file too if an earlier publish had put it there.
    if (reject.has(result.slug)) {
      delete stored.portraits[result.slug];
      continue;
    }
    if (result.match !== "matched" && !approveUnverified && !approve.has(result.slug)) {
      waiting.push(result.slug);
      continue;
    }

    const bytes = new Uint8Array(await readFile(join(outDir, picture.thumbnail)));
    const kind = pictureKind(bytes);
    const size = pictureSize(bytes);
    if (kind === null || size === null || createHash("sha256").update(bytes).digest("hex") !== picture.sha256) {
      failed.push(`${result.slug}: the thumbnail on disk is not the one that was checked`);
      continue;
    }
    const shown = displayCredit(picture.credit, picture.licence.kind);
    if (!shown.usable) {
      held.push(`${result.slug} (${picture.licence.label} asks for a name and the credit on Commons is not fit to print)`);
      delete stored.portraits[result.slug];
      continue;
    }
    const credit = shown.credit;
    const portrait: Portrait = {
      key: `authors/${result.slug}-${picture.sha256.slice(0, 8)}.${kind}`,
      width: size.width,
      height: size.height,
      wikidata: wikidata.id,
      wikipedia: wikidata.enwiki,
      file: picture.file,
      page: picture.commonsPage,
      licence: { kind: picture.licence.kind!, label: picture.licence.label, url: secureLicenceUrl(picture.licence.url ?? "") },
      credit,
      sha256: picture.sha256,
    };
    if (!isPortrait(portrait)) {
      failed.push(`${result.slug}: the record is not valid`);
      continue;
    }
    const existing = stored.portraits[result.slug];
    if (existing?.key === portrait.key) {
      // The avatar was cut from this very picture: keep it (npm run authors:avatars makes the missing ones).
      stored.portraits[result.slug] = existing.avatar ? { ...portrait, avatar: existing.avatar } : portrait;
      unchanged += 1;
      continue;
    }

    // A new key for every new picture: the files are cached for a year, so a replaced picture must not reuse an address.
    const put = await putObject(config, portrait.key, bytes, { contentType: kind === "jpg" ? "image/jpeg" : "image/png", cacheControl: "public, max-age=31536000, immutable" });
    // What the site will do: fetch it without any key.
    const check = put.status === 200 ? await headObject(config, portrait.key, false) : null;
    if (put.status !== 200 || check?.status !== 200 || Number(check.headers.get("content-length")) !== bytes.length) {
      failed.push(`${result.slug}: upload ${put.status}, public read ${check?.status ?? "not tried"}`);
      continue;
    }
    stored.portraits[result.slug] = portrait;
    uploaded += 1;
    console.log(`uploaded ${portrait.key} (${Math.round(bytes.length / 1024)} KB)`);
  }

  stored.portraits = Object.fromEntries(Object.entries(stored.portraits).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  await writeFile(DATA_FILE, `${JSON.stringify(stored, null, 2)}\n`);
  console.log(`\n${uploaded} uploaded, ${unchanged} already up to date, ${Object.keys(stored.portraits).length} portraits in ${DATA_FILE}.`);
  if (waiting.length > 0) console.log(`${waiting.length} waiting for your approval (look at index.html, then --approve-unverified or --approve slug,slug): ${waiting.join(", ")}`);
  for (const line of held) console.log(`HELD BACK ${line}`);
  for (const line of failed) console.log(`FAILED ${line}`);
  if (failed.length > 0) process.exit(1);
}

const outDir = option("--out") ?? "author-images-out";
if (process.argv.includes("--publish")) {
  await publish();
  process.exit(0);
}
const wanted = option("--authors")
  ?.split(",")
  .map((slug) => slug.trim())
  .filter(Boolean);
if (!wanted && !process.argv.includes("--all")) {
  console.log(USAGE);
  process.exit(1);
}

const everyone = await loadAuthors();
const selected = wanted ? wanted.map((slug) => everyone.find((author) => author.slug === slug) ?? { slug, name: slug, years: "", category: null, quotes: 0 }) : everyone.filter((author) => author.quotes > 0);
await mkdir(outDir, { recursive: true });

const results: Result[] = [];
for (const author of selected) {
  let result: Result;
  try {
    result = await lookUp(author, outDir);
  } catch (error) {
    result = { slug: author.slug, name: author.name, years: author.years, category: author.category, outcome: "error", note: error instanceof Error ? error.message : String(error), match: null, wikidata: null, alternatives: [], picture: null };
  }
  results.push(result);
  console.log(`${result.outcome.padEnd(22)} ${author.slug.padEnd(24)} ${result.wikidata?.id ?? "-"} ${result.match ?? ""} ${result.picture ? `${result.picture.licence.label}, ${Math.round(result.picture.thumbnailBytes / 1024)} KB` : result.note}`);
}

// A run on some authors only updates their entries: what the other runs found stays in the report and on the contact sheet.
let report = results;
if (wanted) {
  try {
    const previous = JSON.parse(await readFile(join(outDir, "report.json"), "utf8")) as Result[];
    const bySlug = new Map(previous.map((entry) => [entry.slug, entry]));
    for (const entry of results) bySlug.set(entry.slug, entry);
    report = [...bySlug.values()];
  } catch {
    // no earlier report: this run is the report
  }
}
await writeFile(join(outDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
await writeFile(join(outDir, "index.html"), sheet(report));
console.log(`\n${results.filter((result) => result.outcome === "ok").length} of ${results.length} with a usable picture. Open ${join(outDir, "index.html")} to check them.`);
