import type { Locale } from "../i18n/config.ts";
import { wrapQuote } from "../i18n/format.ts";
import type { PublicQuote } from "../quotes/types.ts";
import { creditFor, resolveVisualText, type TextChoice } from "./choice.ts";
import type { PosterSpec } from "./draw.ts";
import type { VisualFormat, VisualStyle } from "./formats.ts";
import {
  FONT_WEIGHTS,
  LIMITS,
  dimmedLuminance,
  inferText,
  isHexColour,
  limitText,
  lineHeightFor,
  relativeLuminance,
  textColourFor,
  type Alignment,
  type BackgroundChoice,
  type FontChoice,
} from "./options.ts";

/** The font stacks the creator reads from hidden probes: one per typeface, plus the two Arabic ones. */
export type ProbeKey = "serif" | "elegant" | "sans" | "hand" | "display" | "serifAr" | "sansAr";

/** Everything the visitor has chosen. */
export interface CreatorState {
  /** The library quote, or null when the visitor writes their own text. */
  quote: PublicQuote | null;
  choice: TextChoice;
  locale: Locale;
  ownText: string;
  ownAuthor: string;
  ownSource: string;
  /** Shown in place of an own text that is still empty. */
  placeholder: string;
  elements: { logo: boolean; quoteMarks: boolean; author: boolean; source: boolean; address: boolean };
  background: BackgroundChoice;
  customBackground: string;
  image: { bitmap: ImageBitmap; luminance: number } | null;
  /** How much the image is darkened, in percent (0 to 80). */
  dim: number;
  customText: boolean;
  textColour: string;
  font: FontChoice;
  /** Text size in percent of the largest size that fits. */
  size: number;
  align: Alignment;
  format: VisualFormat;
  /** The web address drawn at the bottom. */
  brand: string;
}

/** What only the browser knows: the font stacks, and the colours of the ready-made styles. */
export interface DrawEnvironment {
  stacks: Record<ProbeKey, string>;
  presets: Record<VisualStyle, { background: string; foreground: string }>;
}

/** True while the visitor's own text is empty: there is nothing to download yet. */
export function hasNothingToDraw(state: Pick<CreatorState, "quote" | "ownText">): boolean {
  return state.quote === null && limitText(state.ownText, LIMITS.text).trim() === "";
}

const isArabic = (lang: string) => lang === "ar" || lang.startsWith("ar-");

/**
 * Turns the visitor's choices into what the canvas draws. Pure: no browser needed, so every rule
 * about what goes on the image (which text, which language, which colour, which font) is tested.
 */
export function makeSpec(state: CreatorState, env: DrawEnvironment, hideQuote = false): PosterSpec {
  // What is written, in which language and direction, and what to credit.
  let text: string;
  let lang: string;
  let dir: "ltr" | "rtl";
  let marksLocale: Locale;
  let author: string | null;
  let source: string | null;
  let creditArabic: boolean;

  if (state.quote === null) {
    const typed = limitText(state.ownText, LIMITS.text).trim();
    text = typed === "" ? state.placeholder : typed;
    const inferred = inferText(text);
    lang = inferred.lang;
    dir = inferred.dir;
    marksLocale = lang === "ar" ? "ar" : lang === "zh" || lang === "ja" ? "zh" : state.locale;
    author = limitText(state.ownAuthor, LIMITS.author).trim() || null;
    source = limitText(state.ownSource, LIMITS.source).trim() || null;
    creditArabic = inferText(`${author ?? ""} ${source ?? ""}`).lang === "ar";
  } else {
    const visual = resolveVisualText(state.quote, state.choice, state.locale);
    text = visual.text;
    lang = visual.lang;
    dir = visual.dir;
    marksLocale = visual.marksLocale;
    const credit = creditFor(state.quote, visual.creditLocale);
    author = credit.author;
    source = credit.source;
    creditArabic = visual.creditLocale === "ar";
  }

  // Colours: a ready-made style, a colour of the visitor's choice, or their image. The text colour
  // follows the background, unless the visitor chose one.
  let backgroundColour: string;
  let foreground: string;
  let backgroundImage: ImageBitmap | null = null;
  if (state.background === "color") {
    backgroundColour = isHexColour(state.customBackground) ? state.customBackground : "#0a0a0a";
    foreground = textColourFor(relativeLuminance(backgroundColour));
  } else if (state.background === "image" && state.image) {
    backgroundColour = "#0a0a0a";
    backgroundImage = state.image.bitmap;
    foreground = textColourFor(dimmedLuminance(state.image.luminance, state.dim / 100));
  } else {
    const preset = env.presets[state.background === "paper" || state.background === "clay" ? state.background : "ink"];
    backgroundColour = preset.background;
    foreground = preset.foreground;
  }
  if (state.customText && isHexColour(state.textColour)) foreground = state.textColour;

  return {
    format: state.format,
    background: { color: backgroundColour, image: backgroundImage, dim: state.dim / 100 },
    foreground,
    fonts: {
      quote: isArabic(lang) ? (state.font === "sans" ? env.stacks.sansAr : env.stacks.serifAr) : env.stacks[state.font],
      ui: creditArabic ? env.stacks.sansAr : env.stacks.sans,
    },
    weight: FONT_WEIGHTS[state.font],
    lineHeight: lineHeightFor(lang, state.font),
    quote: state.elements.quoteMarks ? wrapQuote(text, marksLocale) : text,
    lang,
    dir,
    align: state.align,
    sizeScale: state.size / 100,
    showMark: state.elements.logo,
    credit: { author: state.elements.author ? author : null, source: state.elements.source ? source : null },
    brand: state.elements.address ? state.brand : null,
    hideQuote,
  };
}
