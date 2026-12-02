/**
 * The two strokes of the logo mark, drawn in a 32 x 32 box. One definition for the SVG logo
 * (components/site/logo.tsx) and for the canvas that draws the downloadable images
 * (lib/visual/draw.ts), so the mark on an image is exactly the mark of the site.
 */
export const LOGO_MARK_PATHS = [
  "M7.4 5.5h6.6l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H7.3a1.6 1.6 0 0 1-1.55-2Z",
  "M18.4 5.5H25l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H18.3a1.6 1.6 0 0 1-1.55-2Z",
] as const;

/** Where the two strokes sit inside the 32-unit box, so a canvas can place the mark without guessing. */
export const LOGO_MARK_BOUNDS = { x: 5.75, y: 5.5, width: 19.25, height: 13.4 } as const;
