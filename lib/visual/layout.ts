/** The width, in pixels, that a piece of text would take at the font size being tried. */
export type Measure = (text: string) => number;

/**
 * Punctuation that must not begin a line: it stays on the line of the word before it, even if that
 * makes the line a little too long. Latin and full-width (Chinese) closing marks.
 */
const NO_LINE_START = new Set(Array.from(",.;:!?)]}%…’”»，。、；：！？）」』》】"));

const HAS_SEGMENTER = typeof Intl !== "undefined" && "Segmenter" in Intl;

/**
 * Splits text into the pieces a line may break between. `Intl.Segmenter` knows where words end in
 * every script of the site, including Chinese, which has no spaces. Without it (very old browsers)
 * text breaks at spaces only.
 */
export function segments(text: string, locale: string, granularity: "word" | "grapheme" = "word"): string[] {
  if (HAS_SEGMENTER) {
    try {
      return Array.from(new Intl.Segmenter(locale, { granularity }).segment(text), (part) => part.segment);
    } catch {
      // An unsupported locale tag: fall through.
    }
  }
  return granularity === "grapheme" ? Array.from(text) : text.split(/(\s+)/).filter((part) => part !== "");
}

/** A single word wider than the line: cut it between characters so nothing runs off the image. */
function breakLong(word: string, maxWidth: number, measure: Measure, locale: string): { lines: string[]; rest: string } {
  const lines: string[] = [];
  let current = "";
  for (const piece of segments(word, locale, "grapheme")) {
    if (current !== "" && measure(current + piece) > maxWidth) {
      lines.push(current);
      current = piece;
    } else {
      current += piece;
    }
  }
  return { lines, rest: current };
}

/**
 * Greedy line breaking of one paragraph: as many words as fit on each line. Works for left-to-right
 * and right-to-left text alike, because it only measures; where the lines are drawn is the caller's
 * business.
 */
function wrapParagraph(text: string, maxWidth: number, measure: Measure, locale: string): string[] {
  const lines: string[] = [];
  let current = "";

  for (const part of segments(text.replace(/\s+/g, " ").trim(), locale)) {
    const candidate = current + part;
    if (measure(candidate.trimEnd()) <= maxWidth) {
      current = candidate;
      continue;
    }
    if (part.trim() === "") {
      current = candidate; // a space at the end of a line costs nothing
      continue;
    }
    if (NO_LINE_START.has(part.trim())) {
      current = candidate;
      continue;
    }
    if (current.trim() !== "") {
      lines.push(current.trimEnd());
      current = "";
    }
    const word = part.trimStart();
    if (measure(word) > maxWidth) {
      const broken = breakLong(word, maxWidth, measure, locale);
      lines.push(...broken.lines);
      current = broken.rest;
    } else {
      current = word;
    }
  }

  if (current.trim() !== "") lines.push(current.trimEnd());
  return lines;
}

/**
 * Lines for a text. A line break typed by the visitor is kept (a poem stays a poem) and a blank
 * line stays blank; runs of spaces collapse, and blank lines at the very start or end are dropped.
 */
export function wrapLines(text: string, maxWidth: number, measure: Measure, locale: string): string[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .flatMap((paragraph) => (paragraph.trim() === "" ? [""] : wrapParagraph(paragraph, maxWidth, measure, locale)));
  while (lines.length > 0 && lines[0] === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export interface FitOptions {
  text: string;
  locale: string;
  maxWidth: number;
  maxHeight: number;
  minSize: number;
  maxSize: number;
  /** Line height as a multiple of the font size: Arabic and Chinese need more than Latin. */
  lineHeight: number;
  /** The `measure` function for a given font size. */
  measureAt: (size: number) => Measure;
}

export interface FitResult {
  size: number;
  lines: string[];
  /** Height of one line, in pixels. */
  step: number;
  /** False when even the smallest size does not fit: the caller may still draw it, and it will overflow. */
  fits: boolean;
}

/** The text laid out at one font size, and whether it fits its box. */
export function layoutText(options: FitOptions, size: number): FitResult {
  const measure = options.measureAt(size);
  const lines = wrapLines(options.text, options.maxWidth, measure, options.locale);
  const step = size * options.lineHeight;
  const widest = lines.reduce((width, line) => Math.max(width, measure(line)), 0);
  return { size, lines, step, fits: lines.length * step <= options.maxHeight && widest <= options.maxWidth + 0.5 };
}

/** The largest whole font size, between the limits, at which the text fits its box. */
export function fitText(options: FitOptions): FitResult {
  let low = Math.floor(options.minSize);
  let high = Math.floor(options.maxSize);
  let best = layoutText(options, low);
  if (!best.fits) return best;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const attempt = layoutText(options, middle);
    if (attempt.fits) {
      best = attempt;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return best;
}
