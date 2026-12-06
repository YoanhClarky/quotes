/**
 * Checking a quotation against the Project Gutenberg text it says it comes from. Every quote of the sourced batches (v1 to v5)
 * carries a reference such as "Paragraph 284 in the Project Gutenberg plain text, ebook #829. Book page: ...; plain text: <url>".
 * That claim can be verified by anybody: download the plain text, count paragraphs the way the reference does, and look for the words.
 *
 * Counting: a paragraph is a block of lines between blank lines; numbering starts at the "*** START OF THE PROJECT GUTENBERG EBOOK"
 * line, which is paragraph 1; the licence after the "*** END OF ..." line is not counted. That is how the references of the
 * first four batches were numbered (checked on every quote of ebook #829), and how the fifth was made.
 */

/** What the comparison ignores: line wrapping, curly or straight quotes, dash styles, _emphasis_ marks, non-breaking spaces. */
export function normalizeForMatch(text: string): string {
  return text
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[‒-―]|--+/g, "-")
    .replace(/ /g, " ")
    .replace(/_/g, "")
    .replace(/\s*-\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** The numbered paragraphs of a plain text, normalized for comparison. Index 0 is paragraph 1. */
export function numberedParagraphs(raw: string): string[] {
  // A byte order mark at the start of the file is dropped; written as a character code, not as the invisible character itself.
  const text = (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).replace(/\r\n?/g, "\n");
  const start = /^.*\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*$/im.exec(text);
  const fromStart = start ? text.slice(start.index) : text;
  const end = fromStart.search(/\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  return (end >= 0 ? fromStart.slice(0, end) : fromStart)
    .split(/\n\s*\n/)
    .map(normalizeForMatch)
    .filter((paragraph) => paragraph !== "");
}

export interface SourceClaim {
  ebook: number;
  paragraph: number;
  /** The plain text it was counted in ("source edition" or "plain text" in the reference), or null. */
  url: string | null;
}

export function parseSourceClaim(reference: string | undefined): SourceClaim | null {
  const match = /Paragraph (\d+) in the Project Gutenberg plain text, ebook #(\d+)/.exec(reference ?? "");
  if (!match) return null;
  const url = /(?:source edition|plain text): (https?:\/\/\S+?\.txt)/.exec(reference ?? "")?.[1] ?? null;
  return { paragraph: Number(match[1]), ebook: Number(match[2]), url };
}

export type ClaimCheck =
  | { ok: true }
  /** `foundAt` is the paragraph that really holds the words, or null when they are nowhere in the text. */
  | { ok: false; reason: string; foundAt: number | null };

/** Whether the quoted words are in the paragraph the claim names. */
export function checkClaim(quoteText: string, paragraphs: string[], claim: SourceClaim): ClaimCheck {
  const target = normalizeForMatch(quoteText);
  const cited = paragraphs[claim.paragraph - 1];
  if (cited?.includes(target)) return { ok: true };
  const index = paragraphs.findIndex((paragraph) => paragraph.includes(target));
  const foundAt = index >= 0 ? index + 1 : null;
  if (cited === undefined) return { ok: false, reason: `paragraph ${claim.paragraph} does not exist (the text has ${paragraphs.length})`, foundAt };
  return { ok: false, reason: foundAt !== null ? `the words are in paragraph ${foundAt}, not ${claim.paragraph}` : "the words are not in the text", foundAt };
}
