import { readFile } from "node:fs/promises";

import { checkClaim, numberedParagraphs, parseSourceClaim } from "../lib/db/gutenberg.ts";

// Checks the sourced batches against the Project Gutenberg texts they cite: for every quote whose reference says
// "Paragraph N in the Project Gutenberg plain text, ebook #ID", the plain text is downloaded and paragraph N must contain
// the words of the quote. Needs the network and nothing else (no database).
//
//   npm run quotes:verify -- data/catalogue-quotes.v5.json [more files...]
//   npm run quotes:verify                      (every data/catalogue-quotes.v*.json)
//
// A failure is a quote whose words are not where the reference says, or not in the text at all. A quote found one paragraph
// away is a warning, not a failure: the third batch counted paragraphs without the START line (the others count it as
// paragraph 1), so its numbers are one lower than the rest.
const USAGE = "Usage: npm run quotes:verify -- <catalogue-quotes file>...   (default: every data/catalogue-quotes.v*.json)";

const files = process.argv.slice(2);
if (files.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}
const targets = files.length > 0 ? files : ["v1", "v2", "v3", "v4", "v5", "v6"].map((version) => `data/catalogue-quotes.${version}.json`);

const texts = new Map<string, string[] | null>();
/** The text at an address, downloaded once; the network drops a lookup now and then, so a few tries. */
async function paragraphsAt(url: string): Promise<string[] | null> {
  if (!texts.has(url)) {
    let found: string[] | null = null;
    for (let attempt = 0; attempt < 3 && found === null; attempt++) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
        if (response.status === 404) break;
        if (response.ok) found = numberedParagraphs(await response.text());
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
      }
    }
    texts.set(url, found);
  }
  return texts.get(url) ?? null;
}

let checked = 0;
let failures = 0;
let warnings = 0;
let skipped = 0;
for (const file of targets) {
  let batch: { quotes?: Array<{ text: string; author: string; source?: { reference?: string } | null }> };
  try {
    batch = JSON.parse(await readFile(file, "utf8"));
  } catch {
    console.log(`${file}: not found, skipped`);
    continue;
  }
  let fileChecked = 0;
  let fileFailures = 0;
  let fileWarnings = 0;
  for (const quote of batch.quotes ?? []) {
    const claim = parseSourceClaim(quote.source?.reference);
    if (claim === null) {
      skipped++;
      continue;
    }
    const official = `https://www.gutenberg.org/cache/epub/${claim.ebook}/pg${claim.ebook}.txt`;
    let url = claim.url ?? official;
    let paragraphs = await paragraphsAt(url);
    if (paragraphs === null && url !== official) {
      // The edition the reference names is gone (a repository that was renamed): the official text is the next best thing.
      url = official;
      paragraphs = await paragraphsAt(url);
    }
    fileChecked++;
    checked++;
    if (paragraphs === null) {
      fileFailures++;
      failures++;
      console.log(`FAIL ${file} ${quote.author} (ebook #${claim.ebook}): the text could not be downloaded from ${url}`);
      continue;
    }
    const result = checkClaim(quote.text, paragraphs, claim);
    if (result.ok) continue;
    if (result.foundAt !== null && Math.abs(result.foundAt - claim.paragraph) === 1) {
      fileWarnings++;
      warnings++;
    } else {
      fileFailures++;
      failures++;
      console.log(`FAIL ${file} ${quote.author} (ebook #${claim.ebook}, paragraph ${claim.paragraph}): ${result.reason}: ${quote.text.slice(0, 70)}`);
    }
  }
  console.log(`${file}: ${fileChecked} quotes checked, ${fileFailures} failed${fileWarnings > 0 ? `, ${fileWarnings} one paragraph away (numbering convention)` : ""}`);
}
console.log(
  `\n${checked} quotes checked against ${texts.size} Project Gutenberg texts: ${failures} failed, ${warnings} one paragraph away${skipped > 0 ? `, ${skipped} without a Gutenberg reference` : ""}.`,
);
process.exitCode = failures > 0 ? 1 : 0;
