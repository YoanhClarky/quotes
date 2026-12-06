import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * No source file may hold a character that cannot be seen. A NUL, a zero-width space, a "right-to-left
 * override" or a byte order mark in the middle of code makes the file say one thing to the person who
 * reads it and another to the machine (the "Trojan Source" trick), and an editor or a diff may quietly
 * drop one. Where such a character is meant, the code says so with an escape or `String.fromCharCode`.
 * (Zero-width joiners and the marks of right-to-left writing are left alone: Arabic and Persian use them.)
 */

const ROOTS = ["lib", "app", "components", "scripts", "db", "public", "proxy.ts", "next.config.ts"];
const CODE = /\.(ts|tsx|js|mjs|css|sql|html|json)$/;

function forbidden(code: number): string | null {
  if (code === 0) return "NUL";
  if (code < 32 && code !== 9 && code !== 10 && code !== 13) return "a control character";
  if (code === 127) return "DEL";
  if (code >= 128 && code <= 159) return "a C1 control character";
  if (code === 0x200b || code === 0x2060) return "a zero-width space";
  if (code >= 0x202a && code <= 0x202e) return "a text-direction override";
  if (code >= 0x2066 && code <= 0x2069) return "a text-direction isolate";
  if (code === 0xfeff) return "a byte order mark";
  if (code === 0xfffd) return "a replacement character";
  return null;
}

/** Where a text holds a forbidden character: "line:column name". */
export function findInvisible(text: string): string[] {
  const found: string[] = [];
  let line = 1;
  let column = 0;
  for (const char of text) {
    column++;
    const code = char.codePointAt(0) ?? 0;
    if (code === 10) {
      line++;
      column = 0;
      continue;
    }
    const name = forbidden(code);
    if (name) found.push(`${line}:${column} ${name} (U+${code.toString(16).toUpperCase().padStart(4, "0")})`);
  }
  return found;
}

function* files(path: URL): Generator<URL> {
  const stat = statSync(path);
  if (stat.isFile()) {
    if (CODE.test(path.pathname)) yield path;
    return;
  }
  for (const entry of readdirSync(path)) yield* files(new URL(`${entry}${statSync(new URL(entry, path.href.endsWith("/") ? path : `${path.href}/`)).isDirectory() ? "/" : ""}`, path.href.endsWith("/") ? path : `${path.href}/`));
}

describe("source hygiene", () => {
  it("knows what to look for", () => {
    const char = (code: number) => String.fromCharCode(code);
    assert.deepEqual(findInvisible("plain text, accents \u00e9\u00e8, \u4e2d\u6587, \u0639\u0631\u0628\u064a, and an emoji \ud83d\ude00"), []);
    assert.deepEqual(findInvisible(`a${char(0)}b`), ["1:2 NUL (U+0000)"]);
    assert.deepEqual(findInvisible(`one${char(10)}t${char(0x200b)}wo`), ["2:2 a zero-width space (U+200B)"]);
    assert.equal(findInvisible(`x${char(0x202e)}y${char(0x2066)}z${char(0xfeff)}`).length, 3);
    assert.deepEqual(findInvisible(`left${char(0x200f)}right${char(0x200d)}${char(0x200c)}`), [], "the marks and joiners of Arabic and Persian are allowed");
  });

  it("finds none in the code, the styles, the SQL and the public files", () => {
    const problems: string[] = [];
    let visited = 0;
    for (const root of ROOTS) {
      const base = new URL(`../${root}`, import.meta.url);
      for (const file of files(base)) {
        visited++;
        for (const found of findInvisible(readFileSync(file, "utf8"))) problems.push(`${file.pathname.split("/quotes/")[1]}:${found}`);
      }
    }
    assert.ok(visited > 150, `only ${visited} files were looked at: the walk is broken`);
    assert.deepEqual(problems, []);
  });
});
