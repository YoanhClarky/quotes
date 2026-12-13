/**
 * The text of a JSON-LD document, safe to place inside a `<script type="application/ld+json">`
 * element. JSON-LD is data, not script, so the page's Content Security Policy does not apply to it;
 * what keeps a value from breaking out is this escape: "<" (so no value can close the tag with a
 * closing script tag) and the two line terminators of JSON that were once invalid in JavaScript
 * source (character codes 8232 and 8233).
 *
 * The escape is built from character codes on purpose: a backslash-u sequence typed in a source
 * file can be turned into the character itself by an editing tool, which would silently turn the
 * protection into a no-op. `json-ld.test.ts` checks the output for exactly that.
 */
const BACKSLASH = String.fromCharCode(92);

/** The escape of one character in a JSON string: a backslash, "u" and its code in four hexadecimal digits. */
function escapeOf(code: number): string {
  return `${BACKSLASH}u${code.toString(16).padStart(4, "0")}`;
}

const ESCAPED: ReadonlyArray<readonly [RegExp, string]> = [0x3c, 0x2028, 0x2029].map(
  (code) => [new RegExp(String.fromCharCode(code), "g"), escapeOf(code)] as const,
);

export function serializeJsonLd(data: Record<string, unknown>): string {
  return ESCAPED.reduce((text, [pattern, escape]) => text.replace(pattern, escape), JSON.stringify(data));
}
