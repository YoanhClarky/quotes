import { THEME_CATEGORIES, type ThemeCategory } from "../quotes/types.ts";

/**
 * The picture of a topic. Each topic gets its own small composition of colour and shape, worked out from its address and its
 * category, so it is the same on every visit and on every page, belongs to nobody (nothing to license, nothing to credit, no
 * request to another host) and looks like a family: the category sets the colour, the topic sets the drawing. This file only
 * works out numbers and paths; components/topics/topic-art.tsx draws them.
 */

/** The width and height of the drawing. Compositions are centred, so a square crop of it (the topic page) and a wide one (a card) both look right. */
export const ART_WIDTH = 240;
export const ART_HEIGHT = 120;

export type ArtKind = "sun" | "waves" | "rings" | "hills" | "mosaic" | "arches";
export const ART_KINDS: readonly ArtKind[] = ["sun", "waves", "rings", "hills", "mosaic", "arches"];

export interface ArtLayer {
  /** A path in the drawing's own units. */
  d: string;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  opacity: number;
}

export interface TopicArt {
  kind: ArtKind;
  /** The two ends of the background gradient, top then bottom. */
  from: string;
  to: string;
  layers: ArtLayer[];
}

/** A 32-bit FNV-1a hash: the same text always gives the same number, and a small change of the text a very different one. */
export function hashOf(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** A small seeded random generator (mulberry32): every call gives the next number from 0 up to 1, always the same ones for a seed. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value: number): number => Math.round(value * 10) / 10;
const hsl = (hue: number, saturation: number, lightness: number): string => `hsl(${Math.round(((hue % 360) + 360) % 360)} ${Math.round(saturation)}% ${Math.round(lightness)}%)`;

function circle(cx: number, cy: number, r: number): string {
  return `M${round(cx - r)} ${round(cy)}a${round(r)} ${round(r)} 0 1 0 ${round(2 * r)} 0a${round(r)} ${round(r)} 0 1 0 ${round(-2 * r)} 0Z`;
}

/** The colour of a category: the categories are spread round the colour wheel, so neighbouring ones in a list look different. */
export function categoryHue(category: ThemeCategory): number {
  const index = THEME_CATEGORIES.indexOf(category);
  return (Math.max(0, index) * 360) / THEME_CATEGORIES.length + 8;
}

/** The picture of a topic, from its slug and its category. Pure: same input, same picture. */
export function topicArt(slug: string, category: ThemeCategory): TopicArt {
  const seed = hashOf(slug);
  const random = generator(seed);
  const kind = ART_KINDS[seed % ART_KINDS.length]!;
  const hue = categoryHue(category) + (random() - 0.5) * 36;
  const from = hsl(hue, 58 + random() * 10, 64 + random() * 6);
  const to = hsl(hue + 26 + random() * 16, 60 + random() * 10, 36 + random() * 8);
  const light = hsl(hue + 12, 80, 92);
  const dark = hsl(hue + 30, 55, 22);
  const layers: ArtLayer[] = [];
  const fill = (d: string, color: string, opacity: number): void => {
    layers.push({ d, fill: color, stroke: null, strokeWidth: 0, opacity: round(opacity) });
  };
  const line = (d: string, color: string, opacity: number, width: number): void => {
    layers.push({ d, fill: null, stroke: color, strokeWidth: width, opacity: round(opacity) });
  };

  if (kind === "sun") {
    const cx = 104 + random() * 32;
    const cy = 36 + random() * 22;
    fill(circle(cx, cy, 30 + random() * 14), light, 0.9);
    for (let hill = 0; hill < 3; hill++) {
      const base = 78 + hill * 14;
      const rise = 14 + random() * 14;
      fill(`M0 ${ART_HEIGHT}V${round(base)}Q${round(60 + random() * 40)} ${round(base - rise)} ${round(120 + random() * 20)} ${round(base)}T${ART_WIDTH} ${round(base - 4)}V${ART_HEIGHT}Z`, dark, 0.16 + hill * 0.14);
    }
  } else if (kind === "waves") {
    for (let wave = 0; wave < 5; wave++) {
      const y = 38 + wave * 15;
      const amplitude = 7 + random() * 8;
      fill(`M0 ${round(y)}Q${round(30 + random() * 20)} ${round(y - amplitude)} 60 ${round(y)}T120 ${round(y)}T180 ${round(y)}T${ART_WIDTH} ${round(y)}V${ART_HEIGHT}H0Z`, wave % 2 === 0 ? light : dark, wave % 2 === 0 ? 0.2 : 0.14);
    }
  } else if (kind === "rings") {
    const cx = 100 + random() * 40;
    const cy = 40 + random() * 40;
    for (let ring = 0; ring < 6; ring++) line(circle(cx, cy, 14 + ring * 14), light, 0.55 - ring * 0.07, 2 + (ring % 2));
    fill(circle(cx, cy, 8 + random() * 5), light, 0.85);
  } else if (kind === "hills") {
    fill(circle(150 + random() * 40, 34 + random() * 14, 13 + random() * 6), light, 0.85);
    for (let range = 0; range < 3; range++) {
      let d = `M0 ${ART_HEIGHT}`;
      const floor = 92 - range * 14;
      for (let peak = 0; peak <= 4; peak++) d += `L${round(peak * 60 + (random() - 0.5) * 30)} ${round(floor - 6 - random() * (24 - range * 4))}`;
      fill(`${d}L${ART_WIDTH} ${ART_HEIGHT}Z`, dark, 0.2 + range * 0.14);
    }
  } else if (kind === "mosaic") {
    const columns = 8;
    const rows = 4;
    const cell = ART_WIDTH / columns;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const chance = random();
        if (chance < 0.4) continue;
        const x = column * cell;
        const y = row * 30;
        const size = chance > 0.85 ? cell - 6 : cell - 10;
        fill(`M${round(x + 5)} ${y + 5}h${round(size)}v${round(size)}h${round(-size)}Z`, chance > 0.7 ? light : dark, chance > 0.7 ? 0.32 : 0.18);
      }
    }
  } else {
    const cx = 100 + random() * 40;
    for (let arch = 0; arch < 6; arch++) {
      const r = 14 + arch * 14;
      line(`M${round(cx - r)} ${ART_HEIGHT}A${r} ${r} 0 0 1 ${round(cx + r)} ${ART_HEIGHT}`, arch % 2 === 0 ? light : dark, arch % 2 === 0 ? 0.6 : 0.3, 5 + random() * 4);
    }
  }

  return { kind, from, to, layers };
}
