import { LOGO_MARK_BOUNDS, LOGO_MARK_PATHS } from "../brand.ts";
import { fitSmallText, fitText, layoutText } from "./layout.ts";
import { VISUAL_FORMATS, type VisualFormat, type VisualStyle } from "./formats.ts";
import { clamp, type Alignment } from "./options.ts";

/**
 * Draws a quote as an image, in a canvas. This runs in the visitor's browser: the text is laid out
 * with the browser's own fonts and text engine, so Arabic is shaped and written right to left and
 * Chinese uses the fonts of the visitor's system, which a server-side generator could not do
 * without shipping every font. Nothing is sent anywhere, a background photo included.
 *
 * Browser only (it needs a canvas and `document.fonts`); the line breaking it relies on is in
 * layout.ts, where it is tested.
 */
export interface PosterSpec {
  format: VisualFormat;
  /** A colour, and optionally an image drawn over it (cover-fitted) and darkened by `dim` (0 to 1). */
  background: { color: string; image: ImageBitmap | null; dim: number };
  /** The colour of everything drawn on top. */
  foreground: string;
  /** CSS `font-family` lists: one for the quote, one for the small text. */
  fonts: { quote: string; ui: string };
  weight: number;
  /** Line height of the quote, as a multiple of its font size. */
  lineHeight: number;
  /** The quote, quotation marks included. */
  quote: string;
  /** Language and direction of the quote. */
  lang: string;
  dir: "ltr" | "rtl";
  /** Where the text sits: at the start of the line (left, or right for Arabic), centred, or at the end. */
  align: Alignment;
  /** Share (0 to 1) of the largest size that fits: below 1 makes the text smaller. */
  sizeScale: number;
  showMark: boolean;
  /** Author and source: each null when it is left out. */
  credit: { author: string | null; source: string | null };
  /** A small line at the bottom, or null to leave it out. */
  brand: string | null;
  /**
   * Leave the quote out and only measure where it goes. Used while the visitor types straight on the
   * image: the text field laid over the picture then shows the text, and this canvas shows the rest.
   */
  hideQuote?: boolean;
}

export interface PosterResult {
  /** False when the text could not be made to fit even at the smallest size. */
  fits: boolean;
  /** The font size the quote was drawn at, in pixels. */
  quoteSize: number;
  /** The space the quote may take, in canvas pixels: what a text field laid over it must cover. */
  box: { x: number; y: number; width: number; height: number };
  /** Height of one line of the quote, in pixels, and how many lines it takes. */
  step: number;
  lines: number;
}

/**
 * Asks the browser to load the fonts a poster uses: a canvas never waits for them by itself.
 *
 * This never rejects and never throws. Loading a font is an improvement, not a requirement: a
 * browser may refuse the request (some phones reject a font list they cannot parse), the network may
 * be slow or offline, or `document.fonts` may be missing. In every one of those cases the canvas
 * simply draws with the next face of the stack, and the image still gets made.
 */
export function loadPosterFonts(spec: Pick<PosterSpec, "fonts" | "weight" | "quote" | "credit" | "brand">): Promise<void> {
  const small = [spec.credit.author, spec.credit.source, spec.brand].filter(Boolean).join(" ");
  const ask = async (font: string, text: string): Promise<void> => {
    try {
      await document.fonts.load(font, text);
    } catch {
      // Not fatal, see above.
    }
  };
  return Promise.all([ask(`${spec.weight} 64px ${spec.fonts.quote}`, spec.quote), ask(`600 32px ${spec.fonts.ui}`, small || "Aa")]).then(() => undefined);
}

/** The average luminance (0 to 1) of an image, from a small copy of it: enough to choose a readable text colour. */
export function sampleLuminance(image: ImageBitmap): number {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return 0.5;
  ctx.drawImage(image, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    total += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return total / (size * size);
}

export function drawPoster(canvas: HTMLCanvasElement, spec: PosterSpec): PosterResult {
  const { width, height } = VISUAL_FORMATS[spec.format];
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot draw images.");
  const ctx: CanvasRenderingContext2D = context;

  const side = Math.min(width, height);
  const pad = Math.round(side * 0.085);
  const rtl = spec.dir === "rtl";

  // Background: a colour, then an image covering it, then a dark veil so the text stays readable.
  ctx.fillStyle = spec.background.color;
  ctx.fillRect(0, 0, width, height);
  const image = spec.background.image;
  if (image) {
    const cover = Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * cover;
    const drawHeight = image.height * cover;
    ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    if (spec.background.dim > 0) {
      ctx.fillStyle = `rgba(0, 0, 0, ${clamp(spec.background.dim, 0, 1)})`;
      ctx.fillRect(0, 0, width, height);
    }
  }

  ctx.fillStyle = spec.foreground;
  ctx.direction = spec.dir;
  ctx.textBaseline = "middle";
  ctx.fontKerning = "normal";
  ctx.letterSpacing = "0px"; // letter-spacing would cut the joins between Arabic letters

  // Where lines start, from the alignment: the start side flips for right-to-left text.
  const startX = rtl ? width - pad : pad;
  const endX = rtl ? pad : width - pad;
  const anchorX = spec.align === "center" ? width / 2 : spec.align === "start" ? startX : endX;
  ctx.textAlign = spec.align === "center" ? "center" : spec.align === "start" ? (rtl ? "right" : "left") : rtl ? "left" : "right";

  // The mark.
  const markWidth = Math.round(side * 0.13);
  const markScale = markWidth / LOGO_MARK_BOUNDS.width;
  const markHeight = spec.showMark ? LOGO_MARK_BOUNDS.height * markScale : 0;
  if (spec.showMark) {
    const markX = spec.align === "center" ? (width - markWidth) / 2 : spec.align === "start" ? (rtl ? width - pad - markWidth : pad) : rtl ? pad : width - pad - markWidth;
    ctx.save();
    ctx.translate(markX, pad);
    ctx.scale(markScale, markScale);
    ctx.translate(-LOGO_MARK_BOUNDS.x, -LOGO_MARK_BOUNDS.y);
    for (const d of LOGO_MARK_PATHS) ctx.fill(new Path2D(d));
    ctx.restore();
  }

  // Small text (the web address, the author, the source) is fitted to the width of the image: a little
  // smaller first, then over two lines, then cut with an ellipsis. It never runs off the picture.
  const maxLineWidth = width - 2 * pad;
  const smallBlock = (text: string, size: number, weight: number, maxLines: number, lineStep: number) => {
    const fitted = fitSmallText({
      text,
      locale: spec.lang,
      size,
      maxLines,
      maxWidth: maxLineWidth,
      measureAt: (candidate) => (line: string) => {
        ctx.font = `${weight} ${candidate}px ${spec.fonts.ui}`;
        return ctx.measureText(line).width;
      },
    });
    const step = fitted.size * lineStep;
    return { ...fitted, weight, step, height: fitted.lines.length * step };
  };
  const drawSmall = (block: ReturnType<typeof smallBlock>, top: number): void => {
    ctx.font = `${block.weight} ${block.size}px ${spec.fonts.ui}`;
    block.lines.forEach((line, index) => ctx.fillText(line, anchorX, top + (index + 0.5) * block.step));
  };

  // Bottom of the image, from the bottom up: the brand line, then the credit.
  const gap = Math.round(pad * 0.7);
  let contentBottom = height - pad;
  if (spec.brand) {
    const brand = smallBlock(spec.brand, Math.round(side * 0.027), 600, 1, 1);
    const brandY = height - pad - brand.height / 2;
    ctx.globalAlpha = 0.8;
    drawSmall(brand, height - pad - brand.height);
    ctx.globalAlpha = 1;
    contentBottom = brandY - brand.height / 2 - gap;
  }

  const { author, source } = spec.credit;
  if (author || source) {
    const authorBlock = author ? smallBlock(author, Math.round(side * 0.042), 600, 2, 1.3) : null;
    const sourceBlock = source ? smallBlock(source, Math.round(side * 0.032), 400, 2, 1.35) : null;
    const top = contentBottom - (authorBlock?.height ?? 0) - (sourceBlock?.height ?? 0);
    if (authorBlock) drawSmall(authorBlock, top);
    if (sourceBlock) {
      ctx.globalAlpha = 0.85;
      drawSmall(sourceBlock, top + (authorBlock?.height ?? 0));
      ctx.globalAlpha = 1;
    }
    contentBottom = top - gap;
  }

  // The quote, as large as the space between the mark and the credit allows, then scaled down by the visitor's choice.
  const boxTop = pad + markHeight + (spec.showMark ? gap : 0);
  const boxHeight = Math.max(0, contentBottom - boxTop);
  const fitOptions = {
    text: spec.quote,
    locale: spec.lang,
    maxWidth: maxLineWidth,
    maxHeight: boxHeight,
    minSize: side * 0.02,
    maxSize: side * 0.118,
    lineHeight: spec.lineHeight,
    measureAt: (size: number) => (text: string) => {
      ctx.font = `${spec.weight} ${size}px ${spec.fonts.quote}`;
      return ctx.measureText(text).width;
    },
  };
  const largest = fitText(fitOptions);
  const size = spec.sizeScale >= 1 ? largest.size : Math.max(Math.floor(fitOptions.minSize), Math.round(largest.size * clamp(spec.sizeScale, 0.1, 1)));
  const fit = size === largest.size ? largest : layoutText(fitOptions, size);

  if (!spec.hideQuote) {
    ctx.font = `${spec.weight} ${fit.size}px ${spec.fonts.quote}`;
    const blockHeight = fit.lines.length * fit.step;
    const firstLine = boxTop + (boxHeight - blockHeight) / 2;
    fit.lines.forEach((line, index) => {
      if (line !== "") ctx.fillText(line, anchorX, firstLine + (index + 0.5) * fit.step);
    });
  }

  return {
    fits: fit.fits,
    quoteSize: fit.size,
    box: { x: pad, y: boxTop, width: maxLineWidth, height: boxHeight },
    step: fit.step,
    lines: fit.lines.length,
  };
}

/** The two colours of a style, read from the same CSS variables as the sample images on the page. */
export function readPosterColors(style: VisualStyle): { background: string; foreground: string } {
  const css = getComputedStyle(document.documentElement);
  const fallback: Record<VisualStyle, [string, string]> = {
    paper: ["#f4f4f5", "#0a0a0a"],
    ink: ["#0a0a0a", "#fafafa"],
    clay: ["#d61f4b", "#ffffff"],
  };
  return {
    background: css.getPropertyValue(`--tile-${style}-bg`).trim() || fallback[style][0],
    foreground: css.getPropertyValue(`--tile-${style}-fg`).trim() || fallback[style][1],
  };
}
