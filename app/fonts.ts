import { Bebas_Neue, Caveat, Instrument_Sans, Newsreader, Noto_Naskh_Arabic, Noto_Sans_Arabic, Playfair_Display } from "next/font/google";

/**
 * Fonts are downloaded at build time and served from this site: nothing is fetched from Google by
 * a visitor's browser. Chinese uses system fonts (see the font stacks in globals.css).
 *
 * Weight matters on a first visit, so only what the site uses is loaded: the upright style (there
 * is no italic text), no optical-size axis, and the `latin` subset alone. It already holds every
 * accented letter of French, Spanish, Portuguese, German and Italian; `latin-ext` is for Polish,
 * Czech, Turkish and the like, and is preloaded for every visitor if listed. Add it back, and the
 * language, together.
 */
export const serifLatin = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif-latin",
  display: "swap",
});

export const sansLatin = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-sans-latin",
  display: "swap",
});

// Not preloaded: a Latin-language visitor never needs them, and the browser fetches them only if Arabic text appears.
export const serifArabic = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  variable: "--font-serif-arabic",
  display: "swap",
  preload: false,
  // No size-adjusted Arial fallback: it would sit in the font stack and draw the Arabic glyphs
  // itself, so the Arabic face would never be used. See the font stacks in globals.css.
  adjustFontFallback: false,
});

export const sansArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  variable: "--font-sans-arabic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

/*
 * Three more typefaces, for the visual creator only. They are declared here so the build downloads
 * and serves them, but they are not preloaded and nothing on the site's own pages uses them, so a
 * browser fetches a file only when a visitor picks that typeface in the creator. No size-adjusted
 * fallback face either, for the reason given above.
 */
export const elegantLatin = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-elegant",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const handLatin = Caveat({
  subsets: ["latin"],
  variable: "--font-hand",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const displayLatin = Bebas_Neue({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-display",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
});

export const fontVariables = [serifLatin, sansLatin, serifArabic, sansArabic, elegantLatin, handLatin, displayLatin]
  .map((font) => font.variable)
  .join(" ");
