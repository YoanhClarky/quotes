import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

import nextEnv from "@next/env";
import sharp from "sharp";

import { avatarUrl, isPortrait, portraitUrl, type Portrait } from "../lib/authors/portraits.ts";
import { headObject, putObject, s3ConfigFromEnv } from "../lib/storage/s3.ts";

// Cuts a small square picture of every portrait in data/author-portraits.json, for the lists (authors, quotes, search), uploads
// it next to the portrait in the S3 bucket and records it in the data file. A page of fifty authors would otherwise load fifty
// thumbnails of tens of kilobytes each; an avatar is a few kilobytes. It reads each portrait from its public address (no key
// needed), so it can run on any machine that has the AWS keys in .env.
//
//   npm run authors:avatars              (the portraits that have no avatar yet, or whose picture changed)
//   npm run authors:avatars -- --all     (every portrait again)
//
// The square is cut the way the page crops the portrait: the whole width, from a fifth of the way down the picture (faces are near the top).
const DATA_FILE = "data/author-portraits.json";
const SIZE = 160;
const FACE_HEIGHT = 0.2;

nextEnv.loadEnvConfig(process.cwd());
const config = s3ConfigFromEnv();
if (config === null) {
  console.log("AWS_REGION, AWS_S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must all be set in .env (npm run s3:check tests them).");
  process.exit(1);
}

const stored = JSON.parse(await readFile(DATA_FILE, "utf8")) as { version: number; portraits: Record<string, Portrait> };
const everything = process.argv.includes("--all");

let made = 0;
let current = 0;
const failed: string[] = [];
for (const [slug, portrait] of Object.entries(stored.portraits)) {
  if (!everything && portrait.avatar?.source === portrait.sha256) {
    current += 1;
    continue;
  }
  try {
    const response = await fetch(portraitUrl(portrait));
    if (!response.ok) throw new Error(`the portrait answers ${response.status}`);
    const original = new Uint8Array(await response.arrayBuffer());
    if (createHash("sha256").update(original).digest("hex") !== portrait.sha256) throw new Error("the stored portrait is not the one that was checked");

    const meta = await sharp(original).metadata();
    const width = meta.width ?? 0;
    const height = meta.height ?? 0;
    if (width === 0 || height === 0) throw new Error("the portrait has no size");
    const side = Math.min(width, height);
    const left = Math.round((width - side) / 2);
    const top = Math.round((height - side) * FACE_HEIGHT);
    const bytes = new Uint8Array(
      await sharp(original)
        .extract({ left, top, width: side, height: side })
        .resize(SIZE, SIZE, { fit: "cover" })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer(),
    );

    const key = `authors/${slug}-avatar-${createHash("sha256").update(bytes).digest("hex").slice(0, 8)}.jpg`;
    const put = await putObject(config, key, bytes, { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" });
    // What the site will do: fetch it without any key.
    const check = put.status === 200 ? await headObject(config, key, false) : null;
    if (put.status !== 200 || check?.status !== 200 || Number(check.headers.get("content-length")) !== bytes.length) {
      throw new Error(`upload ${put.status}, public read ${check?.status ?? "not tried"}`);
    }
    const next: Portrait = { ...portrait, avatar: { key, width: SIZE, height: SIZE, source: portrait.sha256 } };
    if (!isPortrait(next) || avatarUrl(next) === portraitUrl(next)) throw new Error("the record is not valid");
    stored.portraits[slug] = next;
    made += 1;
    console.log(`${key} (${(bytes.length / 1024).toFixed(1)} KB)`);
  } catch (error) {
    failed.push(`${slug}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

await writeFile(DATA_FILE, `${JSON.stringify(stored, null, 2)}\n`);
console.log(`\n${made} avatars made, ${current} already current, ${Object.keys(stored.portraits).length} portraits in ${DATA_FILE}.`);
for (const line of failed) console.log(`FAILED ${line}`);
if (failed.length > 0) process.exit(1);
