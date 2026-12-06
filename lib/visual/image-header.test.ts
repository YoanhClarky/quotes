import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CHROME_JPEG, CHROME_PNG } from "../account/image-fixtures.ts";
import { HEADER_BYTES, isUsableSize, readImageSize } from "./image-header.ts";

/** A WebP as Chrome writes it (50 by 30, lossless: a "VP8X" file). */
const CHROME_WEBP = Buffer.from(
  "UklGRiICAABXRUJQVlA4WAoAAAAgAAAAMQAAHQAASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABh" +
  "Y3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAAB" +
  "UAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAA" +
  "AAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9Y" +
  "WVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAM" +
  "ZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDhMMwAAAC8xQAcAD3CzzM8w3yxz/oMHZtq2cfmT" +
  "LJP+0wBE9H8gAAAAANAtHwAAAAAAAAAAABdNAAA=",
  "base64",
);

const riff = (form: string, body: Buffer) => {
  const head = Buffer.alloc(20);
  head.write("RIFF", 0, "latin1");
  head.writeUInt32LE(12 + body.length, 4);
  head.write("WEBP", 8, "latin1");
  head.write(form, 12, "latin1");
  head.writeUInt32LE(body.length, 16);
  return Buffer.concat([head, body]);
};

describe("readImageSize", () => {
  it("reads the size of what real browsers make", () => {
    assert.deepEqual(readImageSize(CHROME_PNG), { width: 96, height: 64, kind: "png" });
    assert.deepEqual(readImageSize(CHROME_JPEG), { width: 96, height: 64, kind: "jpeg" });
    assert.deepEqual(readImageSize(CHROME_WEBP), { width: 50, height: 30, kind: "webp" });
  });

  it("reads a GIF, and the three kinds of WebP", () => {
    const gif = Buffer.concat([Buffer.from("GIF89a", "latin1"), Buffer.from([120, 0, 80, 0, 0, 0, 0])]);
    assert.deepEqual(readImageSize(gif), { width: 120, height: 80, kind: "gif" });
    assert.deepEqual(readImageSize(Buffer.concat([Buffer.from("GIF87a", "latin1"), Buffer.from([1, 1, 1, 1, 0, 0, 0])])), { width: 257, height: 257, kind: "gif" });

    const lossy = Buffer.alloc(10);
    lossy.set([0x9d, 0x01, 0x2a], 3);
    lossy.writeUInt16LE(1000 | 0x4000, 6); // the top two bits are a scale, not a size
    lossy.writeUInt16LE(700, 8);
    assert.deepEqual(readImageSize(riff("VP8 ", lossy)), { width: 1000, height: 700, kind: "webp" });

    const lossless = Buffer.alloc(10);
    lossless[0] = 0x2f;
    lossless.writeUInt32LE((1999 | (1499 << 14)) >>> 0, 1);
    assert.deepEqual(readImageSize(riff("VP8L", lossless)), { width: 2000, height: 1500, kind: "webp" });

    const extended = Buffer.alloc(10);
    extended.writeUIntLE(4999, 4, 3);
    extended.writeUIntLE(2999, 7, 3);
    assert.deepEqual(readImageSize(riff("VP8X", extended)), { width: 5000, height: 3000, kind: "webp" });
  });

  it("finds a JPEG's size after long metadata, and gives up when the size is not in the bytes it has", () => {
    const app = (length: number) => Buffer.concat([Buffer.from([0xff, 0xe1, length >> 8, length & 255]), Buffer.alloc(length - 2, 0x41)]);
    const frame = Buffer.from([0xff, 0xc2, 0, 11, 8, 0x0f, 0xa0, 0x1f, 0x40, 1, 1, 0x11, 0]); // progressive, 8000 high by 4000 wide
    const file = Buffer.concat([Buffer.from([0xff, 0xd8]), app(60000), app(60000), Buffer.from([0xff, 0xff]), frame, Buffer.alloc(100)]);
    assert.deepEqual(readImageSize(file), { width: 8000, height: 4000, kind: "jpeg" });
    assert.equal(readImageSize(file.subarray(0, 100000)), null, "cut before the frame");
  });

  it("is not fooled by what only looks like a size", () => {
    // The start of the picture's data comes before any frame: no size.
    assert.equal(readImageSize(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0xff, 0xc0, 0, 11, 8, 0xff, 0xff, 0xff, 0xff, 1, 1, 0x11, 0])), null);
    // DHT, DAC and the "JPG" marker use the codes of a frame's neighbours and are not frames.
    for (const marker of [0xc4, 0xc8, 0xcc]) assert.equal(readImageSize(Buffer.from([0xff, 0xd8, 0xff, marker, 0, 8, 1, 2, 3, 4, 5, 6, 0xff, 0xd9])), null, marker.toString(16));
    assert.equal(readImageSize(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00])), null, "garbage after the start");
  });

  it("gives nothing for what is not a picture of these kinds", () => {
    const cases: Array<[string, Uint8Array]> = [
      ["nothing", new Uint8Array(0)],
      ["HTML", Buffer.from("<!doctype html><script>alert(1)</script>")],
      ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100000" height="100000"/>')],
      ["a PNG signature and nothing else", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      ["a PNG whose first chunk is not a header", Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from("IDAT"), Buffer.alloc(20)])],
      ["a WebP of an unknown form", riff("VP9 ", Buffer.alloc(20))],
      ["a lossy WebP without its start code", riff("VP8 ", Buffer.alloc(20))],
      ["a BMP", Buffer.concat([Buffer.from("BM"), Buffer.alloc(60)])],
    ];
    for (const [name, bytes] of cases) assert.equal(readImageSize(bytes), null, name);
  });

  it("never throws, whatever the bytes", () => {
    let seed = 12345;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    const prefixes = [[], [0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8], [0xff, 0xd8, 0xff, 0xe1], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], [0x52, 0x49, 0x46, 0x46]];
    for (let round = 0; round < 3000; round++) {
      const prefix = prefixes[round % prefixes.length];
      const bytes = Uint8Array.from([...prefix, ...Array.from({ length: next() % 80 }, () => next() & 255)]);
      readImageSize(bytes);
    }
    assert.ok(HEADER_BYTES >= 1024 * 1024);
  });
});

describe("isUsableSize", () => {
  it("accepts a known picture up to the limit, and refuses a picture that is too large, empty or unknown", () => {
    const size = (width: number, height: number) => ({ width, height, kind: "png" as const });
    assert.ok(isUsableSize(size(8000, 6000), 50_000_000));
    assert.ok(isUsableSize(size(5000, 10000), 50_000_000), "exactly the limit");
    assert.ok(!isUsableSize(size(5001, 10000), 50_000_000));
    assert.ok(!isUsableSize(size(40000, 40000), 50_000_000), "a small file that announces a huge picture");
    assert.ok(!isUsableSize(size(0, 10), 50_000_000));
    assert.ok(!isUsableSize(null, 50_000_000));
  });
});
