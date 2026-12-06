import { promisify } from "node:util";
import { deflate, inflate } from "node:zlib";

/**
 * What the server does with an image that a visitor sends, before it is stored and shown to anyone.
 *
 * A browser's word for what a file is ("image/png", a name ending in .png, even the first bytes) is
 * not a reason to keep it: anything can be sent. So the file is not kept, it is *rebuilt*:
 *
 * - A PNG is read chunk by chunk (every checksum checked), its pixels are decompressed with a hard
 *   ceiling on their size, and a new PNG is written from those pixels: one header, one compressed
 *   stream made here, one end. Nothing the sender added survives: no text, no profile, no hidden
 *   chunk, nothing after the end, no odd compressed stream aimed at a decoder.
 * - A JPEG is read segment by segment, and rewritten with only what is needed to show it: the
 *   tables, the frame and the scans. Metadata (EXIF with a position, comments, vendor segments) and
 *   anything after the end are dropped. The compressed scan data itself cannot be checked without
 *   decoding it, which only the browser that shows it does.
 *
 * What a visitor's file may be is also narrow, on purpose: what the creator's own canvas makes (an
 * 8-bit RGB or RGBA PNG, a baseline or progressive JPEG), and no larger than it can be. A file that
 * is anything else, however well formed, is refused rather than corrected.
 *
 * This keeps a file from doing harm as a *file*. It cannot say whether the picture is one that
 * should be public: that is what the back office's "Retirer" is for.
 */

export type ImageProblem = "too_big" | "not_image" | "malformed" | "unsupported" | "dimensions" | "busy";

export class ImageRejected extends Error {
  readonly problem: ImageProblem;
  constructor(problem: ImageProblem) {
    super(`image rejected: ${problem}`);
    this.problem = problem;
  }
}

export interface PngLimits {
  /** What may be sent. */
  maxInputBytes: number;
  /** What may be stored once rebuilt. */
  maxOutputBytes: number;
  /** The longest side, and the most pixels. The creator draws at most 1920 by 1080. */
  maxSide: number;
  maxPixels: number;
}

export interface JpegLimits {
  maxInputBytes: number;
  maxSide: number;
}

export const PNG_LIMITS: PngLimits = { maxInputBytes: 1_500_000, maxOutputBytes: 2_000_000, maxSide: 2560, maxPixels: 4_200_000 };
export const JPEG_LIMITS: JpegLimits = { maxInputBytes: 80 * 1024, maxSide: 1024 };

// ---------------------------------------------------------------------------------------------
// Work that must not pile up. Decompressing and compressing run on the thread pool that also hashes
// passwords, so only a couple of images are worked on at a time; a few wait, the rest are sent away.

const CONCURRENT = 2;
const QUEUED = 8;
let running = 0;
const waiting: Array<() => void> = [];

async function onePlaceAtATime<T>(task: () => Promise<T>): Promise<T> {
  if (running < CONCURRENT) running++;
  else {
    if (waiting.length >= QUEUED) throw new ImageRejected("busy");
    // The place is handed over by whoever leaves, so `running` does not change hands.
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  try {
    return await task();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

// ---------------------------------------------------------------------------------------------
// PNG

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** The CRC-32 of PNG (the one of zlib's `crc32`, which older Node versions do not have). */
export function crc32(...parts: Uint8Array[]): number {
  let crc = 0xffffffff;
  for (const part of parts) for (let index = 0; index < part.length; index++) crc = CRC_TABLE[(crc ^ part[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

const isLetter = (byte: number) => (byte >= 65 && byte <= 90) || (byte >= 97 && byte <= 122);

interface PngHeader {
  width: number;
  height: number;
  colorType: 2 | 6;
}

function readHeader(data: Buffer, limits: PngLimits): PngHeader {
  const width = data.readUInt32BE(0);
  const height = data.readUInt32BE(4);
  if (width < 1 || height < 1 || width > limits.maxSide || height > limits.maxSide || width * height > limits.maxPixels) throw new ImageRejected("dimensions");
  const [bitDepth, colorType, compression, filter, interlace] = [data[8], data[9], data[10], data[11], data[12]];
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || compression !== 0 || filter !== 0 || interlace !== 0) throw new ImageRejected("unsupported");
  return { width, height, colorType };
}

/** The header and the compressed pixel data of a PNG, after checking the structure and every checksum. */
function parsePng(bytes: Buffer, limits: PngLimits): { header: PngHeader; compressed: Buffer } {
  let position = 8;
  let header: PngHeader | null = null;
  const parts: Buffer[] = [];
  let pixels: "none" | "reading" | "done" = "none";
  let ended = false;

  while (position < bytes.length && !ended) {
    if (position + 12 > bytes.length) throw new ImageRejected("malformed");
    const length = bytes.readUInt32BE(position);
    if (length > 0x7fffffff || position + 12 + length > bytes.length) throw new ImageRejected("malformed");
    const typeBytes = bytes.subarray(position + 4, position + 8);
    if (!typeBytes.every(isLetter)) throw new ImageRejected("malformed");
    const data = bytes.subarray(position + 8, position + 8 + length);
    if (crc32(typeBytes, data) !== bytes.readUInt32BE(position + 8 + length)) throw new ImageRejected("malformed");
    position += 12 + length;
    const type = typeBytes.toString("latin1");

    if (header === null) {
      if (type !== "IHDR" || length !== 13) throw new ImageRejected("malformed");
      header = readHeader(data, limits);
      continue;
    }
    if (type === "IHDR") throw new ImageRejected("malformed");
    if (type === "IDAT") {
      if (pixels === "done") throw new ImageRejected("malformed");
      pixels = "reading";
      parts.push(data);
      continue;
    }
    if (pixels === "reading") pixels = "done";
    if (type === "IEND") {
      if (length !== 0 || pixels === "none") throw new ImageRejected("malformed");
      ended = true;
    } else if ((typeBytes[0] & 0x20) === 0 && type !== "PLTE") {
      // A chunk the decoder must understand to show the picture, and this one is not one we know.
      throw new ImageRejected("unsupported");
    }
    // Every other chunk (text, profile, time, animation...) was checked and is dropped.
  }
  if (header === null || !ended) throw new ImageRejected("malformed");
  return { header, compressed: Buffer.concat(parts) };
}

const inflateAsync = promisify(inflate);
const deflateAsync = promisify(deflate);

const IDAT_SIZE = 1 << 20;

/**
 * A PNG that is safe to store and serve, built from the pixels of the one that was sent, or an
 * `ImageRejected` that says why not.
 */
export async function sanitizePng(input: Uint8Array, limits: PngLimits = PNG_LIMITS): Promise<Buffer> {
  if (input.length > limits.maxInputBytes) throw new ImageRejected("too_big");
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) throw new ImageRejected("not_image");

  const { header, compressed } = parsePng(bytes, limits);
  const channels = header.colorType === 6 ? 4 : 3;
  const stride = 1 + header.width * channels;
  const expected = stride * header.height;

  return onePlaceAtATime(async () => {
    // The picture says how big it is. A stream that unpacks to more than that is a bomb, to less is broken.
    let raw: Buffer;
    try {
      raw = await inflateAsync(compressed, { maxOutputLength: expected });
    } catch {
      throw new ImageRejected("malformed");
    }
    if (raw.length !== expected) throw new ImageRejected("malformed");
    for (let row = 0; row < header.height; row++) if (raw[row * stride] > 4) throw new ImageRejected("malformed");

    const packed = await deflateAsync(raw, { level: 6 });
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(header.width, 0);
    ihdr.writeUInt32BE(header.height, 4);
    ihdr[8] = 8;
    ihdr[9] = header.colorType;
    const pieces = [PNG_SIGNATURE, chunk("IHDR", ihdr)];
    for (let start = 0; start < packed.length; start += IDAT_SIZE) pieces.push(chunk("IDAT", packed.subarray(start, start + IDAT_SIZE)));
    pieces.push(chunk("IEND", Buffer.alloc(0)));
    const out = Buffer.concat(pieces);
    if (out.length > limits.maxOutputBytes) throw new ImageRejected("too_big");
    return out;
  });
}

// ---------------------------------------------------------------------------------------------
// JPEG

/**
 * A JPEG that keeps only what shows the picture (see the top of the file), or an `ImageRejected`.
 * Synchronous: nothing is decompressed here.
 */
export function sanitizeJpeg(input: Uint8Array, limits: JpegLimits = JPEG_LIMITS): Buffer {
  if (input.length > limits.maxInputBytes) throw new ImageRejected("too_big");
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new ImageRejected("not_image");

  const kept: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let position = 2;
  let frame = false;
  let tables = false;
  let scans = 0;

  for (;;) {
    // A marker is 0xFF, any number of 0xFF used as padding, then its code.
    if (position >= bytes.length || bytes[position] !== 0xff) throw new ImageRejected("malformed");
    while (position < bytes.length && bytes[position] === 0xff) position++;
    if (position >= bytes.length) throw new ImageRejected("malformed");
    const marker = bytes[position++];

    if (marker === 0xd9) {
      if (!frame || scans === 0) throw new ImageRejected("malformed");
      break; // whatever follows the end is dropped
    }
    // Not allowed between segments: a stuffed zero, TEM, a second start, a restart marker outside a scan.
    if (marker === 0x00 || marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) throw new ImageRejected("malformed");
    if (position + 2 > bytes.length) throw new ImageRejected("malformed");
    const length = bytes.readUInt16BE(position);
    if (length < 2 || position + length > bytes.length) throw new ImageRejected("malformed");
    const body = bytes.subarray(position, position + length); // the length field and what it counts
    const keep = () => kept.push(Buffer.from([0xff, marker]), body);

    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // Baseline, extended sequential, progressive: Huffman coded, 8 bits.
      if (frame || length < 8) throw new ImageRejected("malformed");
      const precision = body[2];
      const height = body.readUInt16BE(3);
      const width = body.readUInt16BE(5);
      const components = body[7];
      if (precision !== 8 || (components !== 1 && components !== 3)) throw new ImageRejected("unsupported");
      if (length !== 8 + 3 * components) throw new ImageRejected("malformed");
      if (height < 1 || width < 1 || height > limits.maxSide || width > limits.maxSide) throw new ImageRejected("dimensions");
      for (let index = 0; index < components; index++) {
        const sampling = body[9 + index * 3];
        const horizontal = sampling >> 4;
        const vertical = sampling & 15;
        if (horizontal < 1 || horizontal > 4 || vertical < 1 || vertical > 4 || body[10 + index * 3] > 3) throw new ImageRejected("malformed");
      }
      frame = true;
      keep();
    } else if ((marker >= 0xc3 && marker <= 0xcf && marker !== 0xc4) || marker === 0xdc || marker === 0xde || marker === 0xdf) {
      // Lossless, differential, arithmetic coding, a height that comes later, hierarchical: not made by a canvas.
      throw new ImageRejected("unsupported");
    } else if (marker === 0xc4) {
      if (length < 19) throw new ImageRejected("malformed");
      keep();
    } else if (marker === 0xdb) {
      if (length < 67) throw new ImageRejected("malformed");
      tables = true;
      keep();
    } else if (marker === 0xdd) {
      if (length !== 4) throw new ImageRejected("malformed");
      keep();
    } else if (marker === 0xda) {
      if (!frame || !tables || length < 8) throw new ImageRejected("malformed");
      const components = body[2];
      if (components < 1 || components > 3 || length !== 6 + 2 * components) throw new ImageRejected("malformed");
      keep();
      // The compressed data runs to the next real marker: a stuffed 0xFF (FF 00) and restart markers are part of it.
      let end = position + length;
      const start = end;
      for (;;) {
        if (end >= bytes.length) throw new ImageRejected("malformed");
        if (bytes[end] !== 0xff) {
          end++;
          continue;
        }
        const next = bytes[end + 1];
        if (next === undefined) throw new ImageRejected("malformed");
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) end += 2;
        else if (next === 0xff) end++;
        else break;
      }
      kept.push(bytes.subarray(start, end));
      scans++;
      position = end;
      continue;
    } else if ((marker >= 0xe0 && marker <= 0xef) || (marker >= 0xf0 && marker <= 0xfd) || marker === 0xfe) {
      // Application data (EXIF, profiles, vendor), extensions and comments: read past, not kept.
    } else {
      throw new ImageRejected("malformed"); // reserved
    }
    position += length;
  }

  kept.push(Buffer.from([0xff, 0xd9]));
  return Buffer.concat(kept);
}
