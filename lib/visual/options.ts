/**
 * The settings of the visual creator that are not about which quote it is: typeface, alignment,
 * colours, limits. Plain TypeScript, so everything that can be decided without a canvas is tested.
 */

export const FONT_CHOICES = ["serif", "elegant", "sans", "hand", "display"] as const;
export type FontChoice = (typeof FONT_CHOICES)[number];

export function isFontChoice(value: unknown): value is FontChoice {
  return typeof value === "string" && (FONT_CHOICES as readonly string[]).includes(value);
}

/** Weight to draw each typeface at: the handwritten one needs more, the poster one has a single weight. */
export const FONT_WEIGHTS: Record<FontChoice, number> = { serif: 500, elegant: 500, sans: 500, hand: 600, display: 400 };

/** Line height, as a multiple of the font size, that suits each typeface for Latin text. */
export const FONT_LINE_HEIGHTS: Record<FontChoice, number> = { serif: 1.22, elegant: 1.25, sans: 1.25, hand: 1.15, display: 1.08 };

export const ALIGNMENTS = ["start", "center", "end"] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export function isAlignment(value: unknown): value is Alignment {
  return typeof value === "string" && (ALIGNMENTS as readonly string[]).includes(value);
}

/** What the background can be: a ready-made style, a colour of the visitor's choice, or their own image. */
export const BACKGROUNDS = ["paper", "ink", "clay", "color", "image"] as const;
export type BackgroundChoice = (typeof BACKGROUNDS)[number];

export function isBackgroundChoice(value: unknown): value is BackgroundChoice {
  return typeof value === "string" && (BACKGROUNDS as readonly string[]).includes(value);
}

export const LIMITS = {
  /** Characters in a text the visitor writes. */
  text: 600,
  author: 80,
  source: 120,
  /** Largest image file accepted as a background. */
  imageBytes: 15 * 1024 * 1024,
  /** Longer side, in pixels, an image is reduced to: more would only slow the drawing down. */
  imageSide: 3000,
  /**
   * Most pixels a photo may have before it is decoded (its header says, see lib/visual/image-header.ts). A
   * phone's biggest camera makes about 50 million; a file that announces more is refused rather than
   * decoded, which would ask the browser for gigabytes.
   */
  imagePixels: 80_000_000,
} as const;

/** The text size as a share of the largest size that fits: from small to filling the space. */
export const SIZE_RANGE = { min: 40, max: 100, step: 5, initial: 100 } as const;

/** How much of an image can be darkened, as a share (0 to 1). */
export const DIM_RANGE = { min: 0, max: 80, step: 5, initial: 35 } as const;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function limitText(value: string, max: number): string {
  return Array.from(value).slice(0, max).join("");
}

/** A colour as `#rrggbb`, as the browser's colour picker produces it. Anything else is refused. */
export function isHexColour(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

/** The relative luminance of a `#rrggbb` colour, from 0 (black) to 1 (white), as WCAG defines it. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(luminanceA: number, luminanceB: number): number {
  const [hi, lo] = [luminanceA, luminanceB].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const DARK_TEXT = "#0a0a0a";
const LIGHT_TEXT = "#ffffff";

/** Black or white text, whichever reads better on a background of this luminance. */
export function textColourFor(backgroundLuminance: number): string {
  const onDark = contrastRatio(backgroundLuminance, relativeLuminance(LIGHT_TEXT));
  const onLight = contrastRatio(backgroundLuminance, relativeLuminance(DARK_TEXT));
  return onDark >= onLight ? LIGHT_TEXT : DARK_TEXT;
}

/** The luminance of an image darkened by a share `dim` (0 to 1) of black laid over it. */
export function dimmedLuminance(luminance: number, dim: number): number {
  return luminance * (1 - clamp(dim, 0, 1));
}

export interface InferredText {
  /** A language tag good enough to choose fonts, break lines and space them: "ar", "he", "zh", "ja" or "en". */
  lang: string;
  dir: "ltr" | "rtl";
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/g;
const KANA = /[\u3040-\u30FF]/g;
const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g;

/**
 * Guesses the script of a text the visitor wrote, so it is drawn with the right fonts, line height
 * and direction. The script with the most letters wins; Latin is the default. This is a guess for
 * drawing, not language identification.
 */
export function inferText(text: string): InferredText {
  const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
  const arabic = count(ARABIC);
  const hebrew = count(HEBREW);
  const kana = count(KANA);
  const han = count(HAN);
  const latin = (text.match(/[A-Za-zÀ-ɏ]/g) ?? []).length;

  const best = Math.max(arabic, hebrew, kana + han, latin);
  if (best === 0) return { lang: "en", dir: "ltr" };
  if (arabic === best) return { lang: "ar", dir: "rtl" };
  if (hebrew === best) return { lang: "he", dir: "rtl" };
  if (kana + han === best) return { lang: kana > 0 ? "ja" : "zh", dir: "ltr" };
  return { lang: "en", dir: "ltr" };
}

/** Line height for a text: at least what the typeface wants, and more for scripts that need room. */
export function lineHeightFor(lang: string, font: FontChoice): number {
  const base = FONT_LINE_HEIGHTS[font];
  if (lang === "ar" || lang.startsWith("ar-")) return Math.max(base, 1.6);
  if (lang === "he" || lang === "zh" || lang === "ja" || lang === "lzh" || lang.startsWith("zh-")) return Math.max(base, 1.45);
  return base;
}
