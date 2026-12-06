import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deflateSync, inflateSync } from "node:zlib";

import { CHROME_JPEG, CHROME_PNG, ihdr, makePng, PNG_SIGNATURE, pngChunk, scanlines } from "./image-fixtures.ts";
import { crc32, ImageRejected, JPEG_LIMITS, PNG_LIMITS, sanitizeJpeg, sanitizePng, type ImageProblem } from "./image-safety.ts";

async function refusal(work: Promise<unknown> | (() => unknown)): Promise<ImageProblem> {
  try {
    await (typeof work === "function" ? work() : work);
  } catch (error) {
    assert.ok(error instanceof ImageRejected, `expected an ImageRejected, got ${String(error)}`);
    return error.problem;
  }
  return assert.fail("expected the image to be refused");
}

/** The chunks of a PNG, in order. */
function chunks(file: Buffer): Array<{ type: string; data: Buffer }> {
  const found = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    found.push({ type: file.toString("latin1", at + 4, at + 8), data: file.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return found;
}

/** The unpacked scanlines of a PNG. */
const pixels = (file: Buffer) => inflateSync(Buffer.concat(chunks(file).filter((entry) => entry.type === "IDAT").map((entry) => entry.data)));

/** A PNG of the given parts, in the order given (signature first). */
const assemble = (...parts: Buffer[]) => Buffer.concat([PNG_SIGNATURE, ...parts]);

describe("crc32", () => {
  it("is the CRC-32 that PNG uses", () => {
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
    assert.equal(crc32(Buffer.from("1234"), Buffer.from("56789")), 0xcbf43926, "in several parts");
    assert.equal(crc32(), 0);
  });
});

describe("sanitizePng", () => {
  it("rebuilds the PNG a real browser makes: same size, same pixels, and only the three chunks it needs", async () => {
    const out = await sanitizePng(CHROME_PNG);
    assert.deepEqual(chunks(out).map((entry) => entry.type), ["IHDR", "IDAT", "IEND"]);
    const header = chunks(out)[0].data;
    assert.equal(header.readUInt32BE(0), 96);
    assert.equal(header.readUInt32BE(4), 64);
    assert.deepEqual(pixels(out), pixels(CHROME_PNG), "the picture is the same");
    assert.deepEqual(await sanitizePng(out), out, "a rebuilt file rebuilds to itself");
  });

  it("accepts RGB as well as RGBA", async () => {
    const rgb = assemble(pngChunk("IHDR", ihdr(30, 20, { colorType: 2 })), pngChunk("IDAT", deflateSync(scanlines(30, 20, 3))), pngChunk("IEND"));
    assert.equal(chunks(await sanitizePng(rgb))[0].data[9], 2);
  });

  it("drops text, EXIF, profiles, animation and private chunks, which may hold anything", async () => {
    const base = makePng(40, 30);
    const idat = chunks(base)[1].data;
    const hostile = assemble(
      pngChunk("IHDR", ihdr(40, 30)),
      pngChunk("tEXt", Buffer.from("Comment\0<script>alert(1)</script>")),
      pngChunk("iTXt", Buffer.from("XML:com.adobe.xmp\0\0\0\0\0<x:xmpmeta>secret</x:xmpmeta>")),
      pngChunk("eXIf", Buffer.from("GPS 48.85N 2.35E")),
      pngChunk("iCCP", Buffer.from("profile\0\0junk")),
      pngChunk("acTL", Buffer.alloc(8)),
      pngChunk("prVt", Buffer.from("MZ\x90\x00 an executable")),
      pngChunk("IDAT", idat),
      pngChunk("zTXt", Buffer.from("late\0\0text")),
      pngChunk("IEND"),
    );
    const out = await sanitizePng(hostile);
    assert.deepEqual(chunks(out).map((entry) => entry.type), ["IHDR", "IDAT", "IEND"]);
    for (const leaked of ["script", "secret", "GPS", "junk", "executable", "late"]) assert.ok(!out.includes(leaked), leaked);
  });

  it("drops what follows the end of the file", async () => {
    const out = await sanitizePng(Buffer.concat([makePng(), Buffer.from("<html><script>alert(1)</script></html>PK\x03\x04")]));
    assert.ok(!out.includes("<html>") && !out.includes("PK"));
    assert.deepEqual(chunks(out).map((entry) => entry.type), ["IHDR", "IDAT", "IEND"]);
  });

  it("drops what follows the compressed stream inside the pixel data", async () => {
    const stream = Buffer.concat([deflateSync(scanlines(40, 30)), Buffer.from("<script>alert(1)</script>")]);
    const file = assemble(pngChunk("IHDR", ihdr(40, 30)), pngChunk("IDAT", stream), pngChunk("IEND"));
    // Either way it is safe: the garbage is not kept, or the file is refused.
    try {
      assert.ok(!(await sanitizePng(file)).includes("<script>"));
    } catch (error) {
      assert.ok(error instanceof ImageRejected && error.problem === "malformed");
    }
  });

  it("joins pixel data that was split into several chunks", async () => {
    const packed = deflateSync(scanlines(40, 30));
    const split = assemble(pngChunk("IHDR", ihdr(40, 30)), pngChunk("IDAT", packed.subarray(0, 20)), pngChunk("IDAT", packed.subarray(20)), pngChunk("IEND"));
    assert.deepEqual(pixels(await sanitizePng(split)), scanlines(40, 30));
  });

  it("refuses what is not a PNG, whatever it claims to be", async () => {
    const cases: Array<[string, Buffer]> = [
      ["nothing", Buffer.alloc(0)],
      ["a few bytes", Buffer.from([0x89, 0x50])],
      ["HTML", Buffer.from("<!doctype html><script>alert(1)</script>")],
      ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
      ["a GIF", Buffer.from("GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff;", "latin1")],
      ["a JPEG", CHROME_JPEG],
      ["a PHP file", Buffer.from("<?php system($_GET['c']); ?>")],
      ["a PE executable", Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)])],
    ];
    for (const [name, bytes] of cases) assert.equal(await refusal(sanitizePng(bytes)), "not_image", name);
  });

  it("refuses the signature of a PNG followed by something else", async () => {
    assert.equal(await refusal(sanitizePng(Buffer.concat([PNG_SIGNATURE, Buffer.from("<html><script>alert(1)</script></html>")]))), "malformed");
    assert.equal(await refusal(sanitizePng(Buffer.concat([PNG_SIGNATURE, Buffer.alloc(2000)]))), "malformed");
    // A real PNG whose end is a web page: the checksums and the length of the first chunk do not agree.
    const glued = Buffer.concat([PNG_SIGNATURE, Buffer.from("\0\0\0\r"), Buffer.from("IHDR"), Buffer.from("<script>alert(1)</script>")]);
    assert.equal(await refusal(sanitizePng(glued)), "malformed");
  });

  it("refuses a file with a wrong checksum, anywhere", async () => {
    const good = makePng();
    const flip = (at: number) => {
      const copy = Buffer.from(good);
      copy[at] ^= 0xff;
      return copy;
    };
    assert.equal(await refusal(sanitizePng(flip(20))), "malformed", "in the header");
    assert.equal(await refusal(sanitizePng(flip(50))), "malformed", "in the pixels");
    assert.equal(await refusal(sanitizePng(flip(good.length - 1))), "malformed", "in the last checksum");
    const text = pngChunk("tEXt", Buffer.from("a\0b"));
    text[text.length - 1] ^= 0xff;
    const withText = assemble(pngChunk("IHDR", ihdr(40, 30)), text, pngChunk("IDAT", chunks(good)[1].data), pngChunk("IEND"));
    assert.equal(await refusal(sanitizePng(withText)), "malformed", "in a chunk that would have been dropped");
  });

  it("refuses a file that is cut short or has no end", async () => {
    const good = makePng();
    assert.equal(await refusal(sanitizePng(good.subarray(0, good.length - 12))), "malformed", "no IEND");
    assert.equal(await refusal(sanitizePng(good.subarray(0, 60))), "malformed", "cut in the pixels");
    assert.equal(await refusal(sanitizePng(good.subarray(0, 20))), "malformed", "cut in the header");
  });

  it("refuses chunks in an impossible order or shape", async () => {
    const idat = pngChunk("IDAT", deflateSync(scanlines(40, 30)));
    const header = pngChunk("IHDR", ihdr(40, 30));
    assert.equal(await refusal(sanitizePng(assemble(idat, header, pngChunk("IEND")))), "malformed", "pixels before the header");
    assert.equal(await refusal(sanitizePng(assemble(header, header, idat, pngChunk("IEND")))), "malformed", "two headers");
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IEND")))), "malformed", "an end without pixels");
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IEND", Buffer.from([1])), idat))), "malformed", "an end with something in it");
    assert.equal(await refusal(sanitizePng(assemble(header, idat, pngChunk("tEXt", Buffer.from("a\0b")), idat, pngChunk("IEND")))), "malformed", "pixel data in two separate pieces");
    assert.equal(await refusal(sanitizePng(assemble(pngChunk("IHDR", Buffer.alloc(12)), idat, pngChunk("IEND")))), "malformed", "a header of the wrong size");
    assert.equal(await refusal(sanitizePng(assemble(pngChunk("IH1R", ihdr(40, 30)), idat, pngChunk("IEND")))), "malformed", "a chunk name that is not letters");
  });

  it("refuses a critical chunk it does not know, and kinds of picture a canvas never makes", async () => {
    const idat = pngChunk("IDAT", deflateSync(scanlines(40, 30)));
    assert.equal(await refusal(sanitizePng(assemble(pngChunk("IHDR", ihdr(40, 30)), pngChunk("XYZW", Buffer.alloc(4)), idat, pngChunk("IEND")))), "unsupported");
    const sixteen = assemble(pngChunk("IHDR", ihdr(40, 30, { depth: 16 })), idat, pngChunk("IEND"));
    const palette = assemble(pngChunk("IHDR", ihdr(40, 30, { colorType: 3 })), idat, pngChunk("IEND"));
    const grey = assemble(pngChunk("IHDR", ihdr(40, 30, { colorType: 0 })), idat, pngChunk("IEND"));
    const interlaced = assemble(pngChunk("IHDR", ihdr(40, 30, { interlace: 1 })), idat, pngChunk("IEND"));
    for (const [name, file] of Object.entries({ sixteen, palette, grey, interlaced })) assert.equal(await refusal(sanitizePng(file)), "unsupported", name);
  });

  it("refuses a picture larger than the creator ever draws, without unpacking it", async () => {
    const tiny = pngChunk("IDAT", deflateSync(Buffer.alloc(10)));
    for (const [width, height] of [[65535, 65535], [4_000_000_000, 4_000_000_000], [2561, 10], [10, 2561], [2560, 2560], [0, 10], [10, 0]]) {
      assert.equal(await refusal(sanitizePng(assemble(pngChunk("IHDR", ihdr(width, height)), tiny, pngChunk("IEND")))), "dimensions", `${width} x ${height}`);
    }
    // The biggest picture the creator draws, and a little more, are fine.
    assert.ok((await sanitizePng(makePng(1920, 1080))).length > 0);
    assert.ok((await sanitizePng(makePng(1080, 1920))).length > 0);
  });

  it("refuses a decompression bomb: a small file that unpacks to far more than the picture is", async () => {
    // 100 MB of zeros packs into about 100 KB; the header says the picture is 40 by 30.
    const bomb = deflateSync(Buffer.alloc(100 * 1024 * 1024), { level: 9 });
    assert.ok(bomb.length < PNG_LIMITS.maxInputBytes, `the bomb is ${bomb.length} bytes, small enough to be sent`);
    const file = assemble(pngChunk("IHDR", ihdr(40, 30)), pngChunk("IDAT", bomb), pngChunk("IEND"));
    const before = process.memoryUsage().rss;
    assert.equal(await refusal(sanitizePng(file)), "malformed");
    assert.ok(process.memoryUsage().rss - before < 60 * 1024 * 1024, "it did not unpack it");
  });

  it("refuses pixel data that is too short, too long, or not compressed data at all", async () => {
    const header = pngChunk("IHDR", ihdr(40, 30));
    const raw = scanlines(40, 30);
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IDAT", deflateSync(raw.subarray(0, raw.length - 1))), pngChunk("IEND")))), "malformed", "one byte short");
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IDAT", deflateSync(Buffer.concat([raw, Buffer.alloc(1)]))), pngChunk("IEND")))), "malformed", "one byte long");
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IDAT", Buffer.from("<script>alert(1)</script>")), pngChunk("IEND")))), "malformed", "text");
    const half = deflateSync(raw);
    assert.equal(await refusal(sanitizePng(assemble(header, pngChunk("IDAT", half.subarray(0, half.length - 6)), pngChunk("IEND")))), "malformed", "a stream cut short");
  });

  it("refuses a scanline with a filter that does not exist", async () => {
    const raw = scanlines(40, 30);
    raw[(1 + 40 * 4) * 7] = 5;
    assert.equal(await refusal(sanitizePng(assemble(pngChunk("IHDR", ihdr(40, 30)), pngChunk("IDAT", deflateSync(raw)), pngChunk("IEND")))), "malformed");
  });

  it("refuses a file over the size it may have, and a rebuilt one over the size it may keep", async () => {
    const file = makePng();
    assert.equal(await refusal(sanitizePng(file, { ...PNG_LIMITS, maxInputBytes: file.length - 1 })), "too_big");
    assert.ok((await sanitizePng(file, { ...PNG_LIMITS, maxInputBytes: file.length })).length > 0);
    assert.equal(await refusal(sanitizePng(file, { ...PNG_LIMITS, maxOutputBytes: 40 })), "too_big");
  });

  it("works on a view of a larger buffer, as the bytes of a form come", async () => {
    const file = makePng();
    const arena = Buffer.concat([Buffer.alloc(100, 7), file, Buffer.alloc(100, 9)]);
    assert.deepEqual(await sanitizePng(new Uint8Array(arena.buffer, arena.byteOffset + 100, file.length)), await sanitizePng(file));
  });

  it("does at most two at once, lets a few wait, and sends the rest away instead of piling up", async () => {
    const file = makePng(300, 200);
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => sanitizePng(file)));
    const done = results.filter((entry) => entry.status === "fulfilled").length;
    const busy = results.filter((entry) => entry.status === "rejected" && entry.reason instanceof ImageRejected && entry.reason.problem === "busy").length;
    assert.equal(done, 10, "two at work and eight waiting");
    assert.equal(busy, 10);
    assert.ok((await sanitizePng(file)).length > 0, "and it is free again afterwards");
  });
});

// ---------------------------------------------------------------------------------------------

/** The markers of a JPEG, in order, up to its end (looking inside the compressed data only for the next marker). */
function markers(file: Buffer): number[] {
  const found: number[] = [];
  let at = 2;
  for (;;) {
    while (file[at] === 0xff) at++;
    const marker = file[at++];
    found.push(marker);
    if (marker === 0xd9) return found;
    at += file.readUInt16BE(at);
    if (marker === 0xda) {
      for (;;) {
        if (file[at] === 0xff && file[at + 1] !== 0 && !(file[at + 1] >= 0xd0 && file[at + 1] <= 0xd7) && file[at + 1] !== 0xff) break;
        at++;
      }
    }
  }
}

const segment = (marker: number, payload: Buffer | string) => {
  const body = Buffer.from(payload as string, "latin1");
  return Buffer.concat([Buffer.from([0xff, marker, (2 + body.length) >> 8, (2 + body.length) & 255]), body]);
};

/** The parts of the real JPEG, to put together again in another way. */
function parts() {
  const at = (marker: number, from = 2) => {
    for (let index = from; index < CHROME_JPEG.length; index++) if (CHROME_JPEG[index] === 0xff && CHROME_JPEG[index + 1] === marker) return index;
    return assert.fail(`no ${marker.toString(16)}`);
  };
  const sos = at(0xda);
  return {
    soi: CHROME_JPEG.subarray(0, 2),
    afterSoi: CHROME_JPEG.subarray(2),
    beforeScan: CHROME_JPEG.subarray(2, sos),
    scan: CHROME_JPEG.subarray(sos, CHROME_JPEG.length - 2),
    eoi: CHROME_JPEG.subarray(CHROME_JPEG.length - 2),
    sof: at(0xc0),
  };
}

describe("sanitizeJpeg", () => {
  it("rebuilds the JPEG a real browser makes: the same picture, without the application segments", () => {
    const out = sanitizeJpeg(CHROME_JPEG);
    assert.deepEqual([...out.subarray(0, 2)], [0xff, 0xd8]);
    assert.deepEqual([...out.subarray(-2)], [0xff, 0xd9]);
    const kept = markers(out);
    assert.ok(kept.includes(0xdb) && kept.includes(0xc4) && kept.includes(0xda) && (kept.includes(0xc0) || kept.includes(0xc2)));
    assert.ok(kept.every((marker) => marker < 0xe0 || marker > 0xef));
    assert.ok(out.length <= CHROME_JPEG.length);
    assert.ok(out.includes(parts().scan.subarray(-60)), "the compressed data is untouched");
    assert.deepEqual(sanitizeJpeg(out), out, "a rebuilt file rebuilds to itself");
  });

  it("drops EXIF with a position, comments, profiles and vendor segments, which may hold anything", () => {
    const { soi, afterSoi } = parts();
    const hostile = Buffer.concat([
      soi,
      segment(0xe1, "Exif\0\0GPS 48.85N 2.35E secret"),
      segment(0xe2, "ICC_PROFILE\0junk"),
      segment(0xed, "Photoshop 3.0\0more secret"),
      segment(0xfe, "<script>alert(1)</script>"),
      segment(0xf5, "vendor extension"),
      afterSoi,
    ]);
    const out = sanitizeJpeg(hostile);
    for (const leaked of ["GPS", "secret", "ICC_PROFILE", "junk", "script", "Photoshop", "vendor"]) assert.ok(!out.includes(leaked), leaked);
    assert.deepEqual(out, sanitizeJpeg(CHROME_JPEG));
  });

  it("drops what follows the end of the picture", () => {
    const out = sanitizeJpeg(Buffer.concat([CHROME_JPEG, Buffer.from("<html><script>alert(1)</script></html>PK\x03\x04")]));
    assert.ok(!out.includes("<html>") && !out.includes("PK"));
    assert.deepEqual(out, sanitizeJpeg(CHROME_JPEG));
  });

  it("keeps restart markers and stuffed bytes in the compressed data, and every scan of a progressive file", () => {
    const { soi, beforeScan, scan, eoi } = parts();
    const withRestarts = Buffer.concat([soi, beforeScan, scan, Buffer.from([0xff, 0x00, 0xff, 0xd0, 0x12, 0xff, 0xd7]), eoi]);
    assert.ok(sanitizeJpeg(withRestarts).includes(Buffer.from([0xff, 0x00, 0xff, 0xd0, 0x12, 0xff, 0xd7])));
    const twoScans = Buffer.concat([soi, beforeScan, scan, scan, eoi]);
    assert.equal(markers(sanitizeJpeg(twoScans)).filter((marker) => marker === 0xda).length, 2);
    const padded = Buffer.concat([soi, Buffer.from([0xff, 0xff, 0xff]), beforeScan, Buffer.from([0xff, 0xff]), scan, eoi]);
    assert.deepEqual(sanitizeJpeg(padded), sanitizeJpeg(CHROME_JPEG), "fill bytes between segments");
  });

  it("refuses what is not a JPEG, whatever it claims to be", async () => {
    const cases: Array<[string, Buffer]> = [
      ["nothing", Buffer.alloc(0)],
      ["HTML", Buffer.from("<html><script>alert(1)</script></html>")],
      ["a PNG", CHROME_PNG],
      ["a GIF", Buffer.from("GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff;", "latin1")],
      ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
    ];
    for (const [name, bytes] of cases) assert.equal(await refusal(() => sanitizeJpeg(bytes)), "not_image", name);
  });

  it("says why, for what is not a JPEG and for a JPEG that is broken", async () => {
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.from("<html>"))), "not_image");
    assert.equal(await refusal(() => sanitizeJpeg(CHROME_PNG.subarray(0, 100))), "not_image");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]))), "malformed", "the first bytes of a JPEG are not a JPEG");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(3000)]))), "malformed");
  });

  it("refuses a file that is cut short, has no picture, or has its segments in an impossible order", async () => {
    const { soi, beforeScan, scan, eoi } = parts();
    assert.equal(await refusal(() => sanitizeJpeg(CHROME_JPEG.subarray(0, CHROME_JPEG.length - 2))), "malformed", "no end");
    assert.equal(await refusal(() => sanitizeJpeg(CHROME_JPEG.subarray(0, 300))), "malformed", "cut in the tables");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, eoi]))), "malformed", "an end and nothing else");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, beforeScan, eoi]))), "malformed", "a frame but no scan");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, scan, eoi]))), "malformed", "a scan before any frame");
    const twoFrames = Buffer.concat([soi, beforeScan, CHROME_JPEG.subarray(parts().sof, parts().sof + 19), scan, eoi]);
    assert.equal(await refusal(() => sanitizeJpeg(twoFrames)), "malformed", "two frames");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, Buffer.from([0xff, 0xe0, 0xff, 0xff]), Buffer.alloc(10), beforeScan, scan, eoi]))), "malformed", "a length that runs off the file");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, Buffer.from([0xff, 0xe0, 0x00, 0x01]), beforeScan, scan, eoi]))), "malformed", "a length smaller than itself");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, Buffer.from("junk"), beforeScan, scan, eoi]))), "malformed", "bytes that are not a segment");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, Buffer.from([0xff, 0xd0]), beforeScan, scan, eoi]))), "malformed", "a restart marker outside a scan");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, Buffer.from([0xff, 0x02, 0x00, 0x02]), beforeScan, scan, eoi]))), "malformed", "a reserved marker");
  });

  it("refuses kinds of JPEG a canvas never makes", async () => {
    const { soi, beforeScan, scan, eoi, sof } = parts();
    const withFrame = (change: (frame: Buffer) => void, marker = 0xc0) => {
      const frame = Buffer.from(CHROME_JPEG.subarray(sof, sof + 2 + 2 + 6 + 3 * CHROME_JPEG[sof + 9]));
      frame[1] = marker;
      change(frame);
      const before = Buffer.concat([CHROME_JPEG.subarray(2, sof), frame, CHROME_JPEG.subarray(sof + frame.length, parts().beforeScan.length + 2)]);
      return Buffer.concat([soi, before, scan, eoi]);
    };
    assert.ok(sanitizeJpeg(withFrame(() => undefined)).length > 0, "the rebuilt frame is accepted as it is");
    assert.equal(await refusal(() => sanitizeJpeg(withFrame(() => undefined, 0xc3))), "unsupported", "lossless");
    assert.equal(await refusal(() => sanitizeJpeg(withFrame(() => undefined, 0xc9))), "unsupported", "arithmetic coding");
    assert.equal(await refusal(() => sanitizeJpeg(withFrame(() => undefined, 0xc5))), "unsupported", "hierarchical");
    assert.equal(await refusal(() => sanitizeJpeg(withFrame((frame) => (frame[4] = 12)))), "unsupported", "12 bits");
    assert.equal(await refusal(() => sanitizeJpeg(withFrame((frame) => (frame[9] = 4)))), "unsupported", "four components");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, segment(0xdc, Buffer.from([0, 20])), beforeScan, scan, eoi]))), "unsupported", "a height that comes later");
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([soi, segment(0xcc, Buffer.from([0, 1])), beforeScan, scan, eoi]))), "unsupported", "arithmetic conditioning");
  });

  it("refuses a picture larger than a thumbnail is, and one with a size of zero", async () => {
    const { sof } = parts();
    const sized = (width: number, height: number) => {
      const copy = Buffer.from(CHROME_JPEG);
      copy.writeUInt16BE(height, sof + 5);
      copy.writeUInt16BE(width, sof + 7);
      return copy;
    };
    assert.ok(sanitizeJpeg(sized(96, 64)).length > 0);
    assert.ok(sanitizeJpeg(sized(JPEG_LIMITS.maxSide, 10)).length > 0);
    for (const [width, height] of [[JPEG_LIMITS.maxSide + 1, 10], [10, JPEG_LIMITS.maxSide + 1], [65535, 65535], [0, 10], [10, 0]]) {
      assert.equal(await refusal(() => sanitizeJpeg(sized(width, height))), "dimensions", `${width} x ${height}`);
    }
  });

  it("refuses a file over the size it may have", async () => {
    assert.equal(await refusal(() => sanitizeJpeg(CHROME_JPEG, { ...JPEG_LIMITS, maxInputBytes: CHROME_JPEG.length - 1 })), "too_big");
    assert.ok(sanitizeJpeg(CHROME_JPEG, { ...JPEG_LIMITS, maxInputBytes: CHROME_JPEG.length }).length > 0);
    assert.equal(await refusal(() => sanitizeJpeg(Buffer.concat([CHROME_JPEG, Buffer.alloc(JPEG_LIMITS.maxInputBytes)]))), "too_big");
  });

  it("works on a view of a larger buffer, as the bytes of a form come", () => {
    const arena = Buffer.concat([Buffer.alloc(100, 7), CHROME_JPEG, Buffer.alloc(100, 9)]);
    assert.deepEqual(sanitizeJpeg(new Uint8Array(arena.buffer, arena.byteOffset + 100, CHROME_JPEG.length)), sanitizeJpeg(CHROME_JPEG));
  });
});
