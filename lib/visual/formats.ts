/**
 * The images the visual creator can make. Sizes are the ones social networks ask for, at twice a
 * typical phone screen width, so the image stays sharp when it is shown full screen.
 */
export const VISUAL_FORMATS = {
  square: { width: 1080, height: 1080, ratio: "1:1" },
  portrait: { width: 1080, height: 1350, ratio: "4:5" },
  story: { width: 1080, height: 1920, ratio: "9:16" },
  landscape: { width: 1920, height: 1080, ratio: "16:9" },
} as const;

export type VisualFormat = keyof typeof VISUAL_FORMATS;
export const VISUAL_FORMAT_KEYS = Object.keys(VISUAL_FORMATS) as VisualFormat[];

export const VISUAL_STYLES = ["paper", "ink", "clay"] as const;
export type VisualStyle = (typeof VISUAL_STYLES)[number];

export function isVisualFormat(value: unknown): value is VisualFormat {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(VISUAL_FORMATS, value);
}

export function isVisualStyle(value: unknown): value is VisualStyle {
  return typeof value === "string" && (VISUAL_STYLES as readonly string[]).includes(value);
}

/**
 * A file name that is safe on every system: lower-case letters, digits, `_` and `-` only. `look` is
 * the background that was chosen ("ink", "color", "image"...).
 */
export function visualFileName(quoteId: string, look: string, format: VisualFormat): string {
  const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9_]/g, "");
  return `quotes-${clean(quoteId) || "quote"}-${clean(look) || "image"}-${format}.png`;
}
