import { deflateSync } from "node:zlib";

import { crc32 } from "./image-safety.ts";

/**
 * Images for tests: two files made by a real browser (Chrome's canvas, `toBlob`, 96 by 64 pixels:
 * a gradient and a word), and a builder for PNGs of any size and shape, to make files that no
 * browser would make. Not used by the site.
 */

/** A PNG as Chrome writes it: 8-bit RGBA, with whatever chunks the browser puts in. */
export const CHROME_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAYAAADlNHIOAAAQAElEQVR4AYyae7C2Z1Xer7X/AWOnCElA0BkPSAs4A4qBIjKBSinS" +
  "EksVOdTQFrUKnVqBmYbhVKFIisoMEdqS0kFAQjgYA0kYCAkxBJJISALhlDNECDkfODgk/Pf291v3/Tzvu/f3pfXe63Cta13rft69" +
  "1/vtQ2Dv7+74283wG8j47V/f/B3+vfavbb532/Dv3nr95nv4d2+9btN+y7Wb7+LfueWazXdu1q8mX7359k3km64iT//WlZtv43d/" +
  "66ub9hu/srlb/+aXN3fjd33zS5v2b3xxcxd+Z/sVmzv/dvoNX9jcid9xw+c37V+/fHMHfvvXLyNftrn9a5du/frPbW5rv2Rz23XD" +
  "b73us5v2a/9mc2v7xZtbr7l4c8s1Fw2/+sLNLat/ZnPzVYt/GvzpzU1XXjD8q5/a3NR+Pvn8zbe+8tc7ft7mxi9P/9InNze2n0s+" +
  "d/PNL54z/RPkT2y+ccXZW//Cxzd7VYlOzDgQAGOlQMNasy0HSZTq3tQ2JjRPf7GDdcslASMR1znwgUEZHXn0MsRThuG789I4dqgS" +
  "smDLKWaAIryZbTmZZg06nFZVqSohXqmOM1gANSU7JbrC7SRVlb3NJtE7iEOI3AZKPHyDSO82GEmbUGdi1mOOiHTM2lPT80PF3bC2" +
  "VZmHAJ5JMTyKtW6JXIOhaZmcd1rgdGAQgRnGYMRoQF7ZLkYFJrbBtI7MDQx2jxYVEQNos4VO/XQqeohmzeMwWCk6mg5jGnej3Stk" +
  "egw4BoMBWBBgWCEooWF/IwfKKFE6fFRqqgYOCpEezwoSJToonoofouxHRY1nOWKdeqQZuQyD1eAwLtLaZfWmDRa6Q7hU7SiLHjQx" +
  "g21iYOFAmWcwUSnEMaumBHu9ETYx10qC6doliWdmbyzTot13s84Apm5661BiNLDJc6f61VcdQnvW5ukMjufIhzN5bqNFnDXF0K21" +
  "Jf05N5435tWOmv7Ug1pJSdvXMrQHddxqozX2rM1bh/ESbkO41cnhWx1PpEbgQPYUu4nOBtaLifDq1oiUO6ZGX6iqRVULRa5A4wUe" +
  "1vWA2bIBV+yJ4inCIABbO4RuIqn+yDxWgcn2FBDHBj9BURWtYSAsPLeTpMB8iNNoq5Q9A3NCvcsdcLDOmGIBLN1tdAqH7WCC3hD7" +
  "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" +
  "RK5CYII=",
  "base64",
);

/** A JPEG as Chrome writes it (quality 0.82). */
export const CHROME_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABh" +
  "Y3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" +
  "AAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAAB" +
  "UAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAA" +
  "AAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9Y" +
  "WVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAM" +
  "ZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAYEBAUEBAYFBQUGBgYHCQ4JCQgICRINDQoO" +
  "FRIWFhUSFBQXGiEcFxgfGRQUHScdHyIjJSUlFhwpLCgkKyEkJST/2wBDAQYGBgkICREJCREkGBQYJCQkJCQkJCQkJCQkJCQkJCQk" +
  "JCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCT/wAARCABAAGADASIAAhEBAxEB/8QAGwABAQEBAQADAAAAAAAAAAAAAgEG" +
  "BQMEBwj/xAApEAABBAICAQMEAgMAAAAAAAABAAIDBAURBhIhBxMxFCNBYRUiMjNx/8QAGAEBAQEBAQAAAAAAAAAAAAAAAgEEAwD/" +
  "xAAZEQEBAAMBAAAAAAAAAAAAAAAAAQIREjH/2gAMAwEAAhEDEQA/AP0eSgSqSgSsjQhKDiqSgSjVQlAlUlAlRUJQJVJQJRpISgSq" +
  "SgSiqEoFUoEo1Y75KBKpKyHqDm7uPGFxWOsOqWM1kGUzaa0OdBHoueWggjsQ3Q2Dre/wtPri1ZKBKweeE/Acng7WNtZO1TyF5mPt" +
  "1Ll2W127h3WRhlc4scCPwQ0g+R4BHRo+oVLIRYqVuNyULMlcmoNMgi+xNH32H6kPg+27Rb2HjzpGxdtQSgSswPUGi+etrG5P6K5M" +
  "a9TIdI/Ysyjemt/v3HYtIDnNa06+dEE8mj6q1f4KXLZnHy4xpuy1K8cs9dvvuY9w6hzpQ0EBh2XFo38E+NzmruN0SgSslV9TcPka" +
  "lafH17t504mc6GqI5ZIhEQHnTXkP0XN/1l+9gjY8rUtf3Y13VzewB04aI/6hZZ6Uu1JQJVJQKJISgSq4oEorHfJXD5XxmDlFCKB8" +
  "8tSzWmbaqW4dd68zf8XAHwR8gg/IJH7XaJQJWjbi+uIKvILPMKh5vX+or0Zu+JlxNN7qskhGvcmHZ72PAd47dWDyexOl8mP04vRT" +
  "042chEWPpZSXJwwx0h7pMheXMdI5zgR9wgEMB1+9EbslAleuVemLGUOATUmVMbLlmz4KhbFupUNbUzHAlzGOl76cxriSAGA+AC46" +
  "O/KDgFylWa2pm2RT1cjLfovNTsyISOeXskb33ICJHDYLdaBGiDvakoEo3KlzGO5LwrIcpx8NbJZDETyND+z5cUSI3EjT4dTB8TgB" +
  "893b2f0BqKsBqVIa5llmMUbWe5K7b36GtuP5J+SvYlAlC5WlIhQJVJQJQpRCUCVSUCVFd8lAlUlAlaHFCUCVSUCUaSEoEqkoEoqh" +
  "KBVKBKNWI4oEqkoEokhKBKpKBKlV/9k=",
  "base64",
);

export function pngChunk(type: string, data: Uint8Array = new Uint8Array(0)): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function ihdr(width: number, height: number, { depth = 8, colorType = 6, interlace = 0 } = {}): Buffer {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = depth;
  data[9] = colorType;
  data[12] = interlace;
  return data;
}

/** The unpacked scanlines of a plain picture: one filter byte (0) per row, then the pixels. */
export function scanlines(width: number, height: number, channels = 4, fill = 200): Buffer {
  const row = Buffer.alloc(1 + width * channels, fill);
  row[0] = 0;
  return Buffer.concat(Array.from({ length: height }, () => row));
}

/** A valid 8-bit RGBA PNG of one colour, `width` by `height`. */
export function makePng(width = 40, height = 30): Buffer {
  return Buffer.concat([PNG_SIGNATURE, pngChunk("IHDR", ihdr(width, height)), pngChunk("IDAT", deflateSync(scanlines(width, height))), pngChunk("IEND")]);
}
