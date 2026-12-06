import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CsvError, detectDelimiter, parseCsv } from "./csv.ts";

const enc = new TextEncoder();

async function* chunked(bytes: Uint8Array, size: number): AsyncGenerator<Uint8Array> {
  for (let start = 0; start < bytes.length; start += size) yield bytes.slice(start, start + size);
}

describe("parseCsv", () => {
  it("reads headers and rows", async () => {
    const table = await parseCsv("a,b,c\n1,2,3\n4,5,6\n");
    assert.deepEqual(table.headers, ["a", "b", "c"]);
    assert.deepEqual(table.rows.map((row) => row.cells), [["1", "2", "3"], ["4", "5", "6"]]);
    assert.deepEqual(table.rows.map((row) => row.line), [2, 3]);
  });

  it("handles quoted fields with separators, doubled quotes and line breaks, and counts lines through them", async () => {
    const table = await parseCsv('text,author\n"He said ""hi"", then left","A\nB"\nplain,C\n');
    assert.deepEqual(table.rows[0].cells, ['He said "hi", then left', "A\nB"]);
    assert.equal(table.rows[0].line, 2);
    assert.deepEqual(table.rows[1].cells, ["plain", "C"]);
    assert.equal(table.rows[1].line, 4);
  });

  it("accepts CRLF, LF and a lone CR as line endings, with or without a final one", async () => {
    for (const eol of ["\r\n", "\n", "\r"]) {
      const table = await parseCsv(`a,b${eol}1,2${eol}3,4`);
      assert.deepEqual(table.rows.map((row) => row.cells), [["1", "2"], ["3", "4"]], JSON.stringify(eol));
    }
  });

  it("drops a byte-order mark, in a string and in bytes", async () => {
    assert.deepEqual((await parseCsv("\uFEFFtext,author\nx,y")).headers, ["text", "author"]);
    assert.deepEqual((await parseCsv(chunked(new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode("text,author\nx,y")]), 3))).headers, ["text", "author"]);
  });

  it("detects the separator: comma, semicolon (French spreadsheets) or tab", async () => {
    assert.equal(detectDelimiter("a;b;c"), ";");
    assert.equal(detectDelimiter("a\tb\tc"), "\t");
    assert.equal(detectDelimiter("a,b;c,d"), ",");
    assert.equal(detectDelimiter('"a;b;c",d'), ",");
    assert.equal(detectDelimiter("single"), ",");
    const table = await parseCsv("texte;auteur\n« Bonjour, monde »;Moi\n");
    assert.equal(table.delimiter, ";");
    assert.deepEqual(table.rows[0].cells, ["« Bonjour, monde »", "Moi"]);
  });

  it("gives the same result however the bytes are cut into chunks, including inside a multi-byte character", async () => {
    const source = 'texte,auteur,note\n"Café, ""noir""\nsans sucre",Léopold,日本語 ✓\r\n"x",y,z\n';
    const whole = await parseCsv(source);
    const bytes = enc.encode(source);
    for (const size of [1, 2, 3, 5, 7, 64]) {
      assert.deepEqual(await parseCsv(chunked(bytes, size)), whole, `chunks of ${size}`);
    }
  });

  it("skips blank lines but keeps a row that is only separators", async () => {
    const table = await parseCsv("a,b\n\n1,2\n\n\n,\n3,4\n");
    assert.deepEqual(table.rows.map((row) => row.cells), [["1", "2"], ["", ""], ["3", "4"]]);
  });

  it("keeps spaces and pads nothing: shorter and longer rows come back as they are", async () => {
    const table = await parseCsv("a,b,c\n1,2\n1,2,3,4\n");
    assert.deepEqual(table.rows.map((row) => row.cells), [["1", "2"], ["1", "2", "3", "4"]]);
  });

  it("treats a quote in the middle of an unquoted field as text", async () => {
    assert.deepEqual((await parseCsv('a,b\n5" long,x\n')).rows[0].cells, ['5" long', "x"]);
  });

  it("fails clearly: unclosed quote, text after a closing quote, empty file, invalid UTF-8", async () => {
    await assert.rejects(parseCsv('a,b\n"never closed,x\n'), (error: unknown) => error instanceof CsvError && /jamais refermé/.test(error.message) && error.line === 2);
    await assert.rejects(parseCsv('a,b\n"quoted"junk,x\n'), (error: unknown) => error instanceof CsvError && /guillemet fermant/.test(error.message) && error.line === 2);
    await assert.rejects(parseCsv(""), /vide/);
    await assert.rejects(parseCsv("\n\n"), /vide/);
    await assert.rejects(parseCsv(chunked(new Uint8Array([0x61, 0x2c, 0x62, 0x0a, 0xe9, 0x2c, 0x78]), 4)), /UTF-8/);
  });

  it("enforces its limits", async () => {
    const limits = { maxFieldLength: 10, maxColumns: 3, maxRows: 2 };
    await assert.rejects(parseCsv("a,b,c,d\n1,2,3,4", limits), /Trop de colonnes/);
    await assert.rejects(parseCsv("a\n1\n2\n3", limits), /Trop de lignes/);
    await assert.rejects(parseCsv("a\n01234567890123", limits), /dépasse/);
    await assert.rejects(parseCsv('a\n"01234567890123', limits), /dépasse|refermé/);
  });

  it("reads 50,000 quotes (about 10 MB) in well under a few seconds", async () => {
    const text = "Un texte de citation assez long pour ressembler à une vraie citation, avec une virgule, et des « guillemets ».";
    const lines = ["text,author,theme,language,translation_fr"];
    for (let index = 0; index < 50_000; index++) lines.push(`"${text} ${index}","Auteur ${index % 900}",theme-${index % 50},en,"${text}"`);
    const bytes = enc.encode(lines.join("\n"));
    assert.ok(bytes.length > 9_000_000);
    const started = performance.now();
    const table = await parseCsv(chunked(bytes, 65_536));
    const elapsed = performance.now() - started;
    assert.equal(table.rows.length, 50_000);
    assert.equal(table.rows[49_999].cells[0].endsWith("49999"), true);
    assert.ok(elapsed < 5_000, `took ${Math.round(elapsed)} ms`);
    console.log(`      50,000 rows parsed in ${Math.round(elapsed)} ms`);
  });
});
