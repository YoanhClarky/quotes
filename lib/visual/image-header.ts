/**
 * The size of a picture, read from the first bytes of its file, before anything decodes it.
 *
 * A background photo never leaves the visitor's device, but a hostile file is still a danger to the
 * visitor: a PNG of 1 MB can announce 40,000 by 40,000 pixels, and decoding it asks the browser for
 * gigabytes, which closes the tab (or the phone's browser). The file's size says nothing about that,
 * its header does. Only the kinds of picture a visitor really has are read (PNG, JPEG, GIF, WebP);
 * anything else gives null, and the creator does not use it.
 */

export interface ImageSize {
  width: number;
  height: number;
  kind: "png" | "jpeg" | "gif" | "webp";
}

/** How much of the start of a file is enough: a JPEG's size comes after its metadata, which may be long. */
export const HEADER_BYTES = 2 * 1024 * 1024;

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const le16 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8);
const be16 = (bytes: Uint8Array, at: number) => (bytes[at] << 8) | bytes[at + 1];
const be32 = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;

function png(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 24 || ascii(bytes, 12, 4) !== "IHDR") return null;
  return { width: be32(bytes, 16), height: be32(bytes, 20), kind: "png" };
}

function gif(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 10) return null;
  return { width: le16(bytes, 6), height: le16(bytes, 8), kind: "gif" };
}

function webp(bytes: Uint8Array): ImageSize | null {
  if (bytes.length < 30) return null;
  const form = ascii(bytes, 12, 4);
  if (form === "VP8 ") {
    // Lossy: after the frame tag comes the start code 9d 01 2a, then 14 bits of width and of height.
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    return { width: le16(bytes, 26) & 0x3fff, height: le16(bytes, 28) & 0x3fff, kind: "webp" };
  }
  if (form === "VP8L") {
    // Lossless: a signature byte, then 14 bits of width - 1 and of height - 1.
    if (bytes[20] !== 0x2f) return null;
    const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, kind: "webp" };
  }
  if (form === "VP8X") {
    // Extended: the canvas, 24 bits each, minus one.
    return {
      width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
      height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      kind: "webp",
    };
  }
  return null;
}

function jpeg(bytes: Uint8Array): ImageSize | null {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    while (bytes[at] === 0xff) at++;
    const marker = bytes[at++];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // no length
    if (marker === 0xd9 || marker === 0xda) return null; // the picture's data starts, and no size came before it
    if (at + 2 > bytes.length) return null;
    const length = be16(bytes, at);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (length < 8 || at + 7 > bytes.length) return null;
      return { width: be16(bytes, at + 5), height: be16(bytes, at + 3), kind: "jpeg" };
    }
    if (length < 2) return null;
    at += length;
  }
  return null;
}

/** The size announced by the start of a file, or null when it is not a PNG, JPEG, GIF or WebP, or the size is not in these bytes. */
export function readImageSize(bytes: Uint8Array): ImageSize | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") return png(bytes);
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes);
  if (bytes.length >= 6 && (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")) return gif(bytes);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return webp(bytes);
  return null;
}

/** Whether a picture of this size may be decoded as a background: a known kind, with a size, and not more pixels than `maxPixels`. */
export function isUsableSize(size: ImageSize | null, maxPixels: number): size is ImageSize {
  return size !== null && size.width >= 1 && size.height >= 1 && size.width * size.height <= maxPixels;
}
