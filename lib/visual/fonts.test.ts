import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { loadPosterFonts } from "./draw.ts";

const spec = {
  fonts: { quote: "Newsreader, serif", ui: "system-ui, sans-serif" },
  weight: 400,
  quote: "Hello",
  credit: { author: "Someone", source: null },
  brand: "Quotes",
};

const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");

function fakeDocument(fonts: unknown): void {
  Object.defineProperty(globalThis, "document", { value: { fonts }, configurable: true, writable: true });
}

afterEach(() => {
  if (realDocument) Object.defineProperty(globalThis, "document", realDocument);
  else Reflect.deleteProperty(globalThis, "document");
});

// A phone that refuses, or cannot answer, a font request used to stop the whole image from being
// drawn ("The image could not be created"). Fonts are an improvement, never a requirement.
describe("asking for fonts never stops an image from being made", () => {
  it("asks for both the quote's face and the small text's face", async () => {
    const asked: string[] = [];
    fakeDocument({ load: async (font: string) => void asked.push(font) });
    await loadPosterFonts(spec);
    assert.deepEqual(asked, ["400 64px Newsreader, serif", "600 32px system-ui, sans-serif"]);
  });

  it("carries on when the browser rejects the request", async () => {
    fakeDocument({ load: () => Promise.reject(new DOMException("The string did not match the expected pattern.", "SyntaxError")) });
    await assert.doesNotReject(loadPosterFonts(spec));
  });

  it("carries on when the browser throws straight away", async () => {
    fakeDocument({
      load: () => {
        throw new TypeError("not allowed");
      },
    });
    await assert.doesNotReject(loadPosterFonts(spec));
  });

  it("carries on when the browser has no font loading at all", async () => {
    fakeDocument(undefined);
    await assert.doesNotReject(loadPosterFonts(spec));
  });
});
