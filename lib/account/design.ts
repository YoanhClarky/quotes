import { withoutControls } from "../db/fields.ts";
import { QUOTE_ID_PATTERN } from "../quotes/types.ts";
import { isTextChoice, type TextChoice } from "../visual/choice.ts";
import { isVisualFormat, type VisualFormat } from "../visual/formats.ts";
import {
  DIM_RANGE,
  LIMITS,
  SIZE_RANGE,
  isAlignment,
  isBackgroundChoice,
  isFontChoice,
  isHexColour,
  limitText,
  type Alignment,
  type BackgroundChoice,
  type FontChoice,
} from "../visual/options.ts";

/**
 * What a saved creation is: the creator's settings, not its picture. The picture is drawn again
 * from these, in the visitor's browser, with the same code that drew it the first time. That is
 * also why a photo chosen as a background cannot be part of it: a photo never leaves the device.
 * It is kept as `background: "image"` so the creator can say that a photo was used, and draws a
 * plain colour in its place.
 *
 * Everything that comes back from a browser is checked here before it is stored: the shape is
 * exact (no field that is not listed), every value is of the right type and within its range.
 */

export const DESIGN_VERSION = 1;

export interface CreationDesign {
  v: typeof DESIGN_VERSION;
  /** A library quote, by id; null when the text is the person's own. */
  quoteId: string | null;
  /** Which wording of a library quote: its original or a translation. */
  choice: TextChoice;
  /** The person's own text, used when `quoteId` is null (empty strings otherwise). */
  own: { text: string; author: string; source: string };
  elements: { logo: boolean; quoteMarks: boolean; author: boolean; source: boolean; address: boolean };
  background: BackgroundChoice;
  customBackground: string;
  /** How much a photo is darkened, in percent. */
  dim: number;
  customText: boolean;
  textColour: string;
  font: FontChoice;
  size: number;
  align: Alignment;
  format: VisualFormat;
}

const ELEMENT_KEYS = ["logo", "quoteMarks", "author", "source", "address"] as const;
const TOP_KEYS = ["v", "quoteId", "choice", "own", "elements", "background", "customBackground", "dim", "customText", "textColour", "font", "size", "align", "format"];

function plainObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function hasExactly(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function integerIn(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

/** The design if `value` is a well-formed one, normalised; null otherwise. Never throws. */
export function parseDesign(value: unknown): CreationDesign | null {
  const input = plainObject(value);
  if (input === null || !hasExactly(input, TOP_KEYS) || input.v !== DESIGN_VERSION) return null;

  const quoteId = input.quoteId;
  if (quoteId !== null && !(typeof quoteId === "string" && QUOTE_ID_PATTERN.test(quoteId))) return null;
  if (!isTextChoice(input.choice)) return null;

  const own = plainObject(input.own);
  if (own === null || !hasExactly(own, ["text", "author", "source"])) return null;
  if (typeof own.text !== "string" || typeof own.author !== "string" || typeof own.source !== "string") return null;

  const elements = plainObject(input.elements);
  if (elements === null || !hasExactly(elements, ELEMENT_KEYS) || !ELEMENT_KEYS.every((key) => typeof elements[key] === "boolean")) return null;

  if (!isBackgroundChoice(input.background) || !isHexColour(input.customBackground) || !isHexColour(input.textColour)) return null;
  if (typeof input.customText !== "boolean" || !isFontChoice(input.font) || !isAlignment(input.align) || !isVisualFormat(input.format)) return null;
  const dim = integerIn(input.dim, DIM_RANGE.min, DIM_RANGE.max);
  const size = integerIn(input.size, SIZE_RANGE.min, SIZE_RANGE.max);
  if (dim === null || size === null) return null;

  const text = limitText(withoutControls(own.text), LIMITS.text);
  // A library quote and a text of one's own are two different things: a design says which, not both.
  if (quoteId === null && text.trim() === "") return null;

  return {
    v: DESIGN_VERSION,
    quoteId,
    choice: input.choice,
    own: quoteId === null ? { text, author: limitText(withoutControls(own.author, false), LIMITS.author), source: limitText(withoutControls(own.source, false), LIMITS.source) } : { text: "", author: "", source: "" },
    elements: Object.fromEntries(ELEMENT_KEYS.map((key) => [key, elements[key] as boolean])) as CreationDesign["elements"],
    background: input.background,
    customBackground: input.customBackground.toLowerCase(),
    dim,
    customText: input.customText,
    textColour: input.textColour.toLowerCase(),
    font: input.font,
    size,
    align: input.align,
    format: input.format,
  };
}

/** A title to show when the person gave none: how their own text starts, or nothing for a library quote (the page names the quote). */
export function defaultTitle(design: CreationDesign): string | null {
  if (design.quoteId !== null) return null;
  const text = design.own.text.replace(/\s+/g, " ").trim();
  if (text === "") return null;
  return [...text].length > 60 ? `${[...text].slice(0, 57).join("")}…` : text;
}

/** A title as it is kept: spaces collapsed, control characters gone, 1 to 80 characters; null when nothing is left. */
export function cleanTitle(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\p{C}/gu, " ").replace(/\s+/g, " ").trim();
  if (cleaned === "") return null;
  return [...cleaned].slice(0, 80).join("");
}

/** What the creator keeps in its own state, in the shapes it keeps it. */
export interface CreatorSettings {
  /** The library quote, by id, or null for the person's own text. */
  quoteId: string | null;
  choice: TextChoice;
  ownText: string;
  ownAuthor: string;
  ownSource: string;
  elements: CreationDesign["elements"];
  background: BackgroundChoice;
  customBackground: string;
  dim: number;
  customText: boolean;
  textColour: string;
  font: FontChoice;
  size: number;
  align: Alignment;
  format: VisualFormat;
}

/**
 * The design to save for what the creator holds now. A photo is never part of it (see the top of this
 * file): a background of "image" is kept as that word, which only says that a photo was used.
 */
export function designFromSettings(settings: CreatorSettings): CreationDesign {
  const own = settings.quoteId === null;
  return {
    v: DESIGN_VERSION,
    quoteId: settings.quoteId,
    choice: settings.choice,
    own: own
      ? { text: limitText(settings.ownText, LIMITS.text), author: limitText(settings.ownAuthor, LIMITS.author), source: limitText(settings.ownSource, LIMITS.source) }
      : { text: "", author: "", source: "" },
    elements: { ...settings.elements },
    background: settings.background,
    customBackground: settings.customBackground.toLowerCase(),
    dim: Math.round(settings.dim),
    customText: settings.customText,
    textColour: settings.textColour.toLowerCase(),
    font: settings.font,
    size: Math.round(settings.size),
    align: settings.align,
    format: settings.format,
  };
}

/**
 * The creator's state for a saved design. `availableQuoteIds` are the library quotes the creator
 * can show: a design that points at one that is gone (or never loaded) falls back to the first, or
 * to an empty text of one's own, rather than to a blank image. A photo background comes back as the
 * plain colour style "clay", and `photoLost` says so, so the creator can tell the person.
 */
export function settingsFromDesign(design: CreationDesign, availableQuoteIds: string[]): CreatorSettings & { photoLost: boolean } {
  const quoteId = design.quoteId === null ? null : availableQuoteIds.includes(design.quoteId) ? design.quoteId : (availableQuoteIds[0] ?? null);
  return {
    quoteId,
    choice: design.choice,
    ownText: design.own.text,
    ownAuthor: design.own.author,
    ownSource: design.own.source,
    elements: { ...design.elements },
    background: design.background === "image" ? "clay" : design.background,
    customBackground: design.customBackground,
    dim: design.dim,
    customText: design.customText,
    textColour: design.textColour,
    font: design.font,
    size: design.size,
    align: design.align,
    format: design.format,
    photoLost: design.background === "image",
  };
}
