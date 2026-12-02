import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** The custom properties declared in the first block that follows `selector`. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  assert.ok(start !== -1, `${selector} not found in globals.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2].toLowerCase()]));
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const light = tokens(":root {");
const dark = tokens(':root[data-theme="dark"]');
const systemDark = tokens(':root:not([data-theme="light"])');

describe("colour tokens", () => {
  it("are all found", () => {
    for (const set of [light, dark, systemDark]) {
      for (const name of ["bg", "bg-sunken", "fg", "muted", "line", "accent", "on-accent"]) assert.ok(set[name], name);
    }
    for (const name of ["tile-paper-bg", "tile-paper-fg", "tile-ink-bg", "tile-ink-fg", "tile-clay-bg", "tile-clay-fg"]) {
      assert.ok(light[name], name);
    }
  });

  it("are the same in the 'follow the system' dark theme and the manual dark theme", () => {
    assert.deepEqual(systemDark, dark);
  });

  for (const [name, set] of [["light", light], ["dark", dark]] as const) {
    it(`meet WCAG AA (4.5:1) for every text pair in the ${name} theme`, () => {
      const pairs: Array<[string, string, string]> = [
        ["fg", "bg", "text on the page"],
        ["fg", "bg-sunken", "text on a tinted section"],
        ["muted", "bg", "secondary text on the page"],
        ["muted", "bg-sunken", "secondary text on a tinted section (footer, preview)"],
        ["accent", "bg", "accent text and badges on the page"],
        ["accent", "bg-sunken", "accent badges on a tinted section"],
        ["on-accent", "accent", "selected text"],
      ];
      for (const [fg, bg, what] of pairs) {
        const ratio = contrast(set[fg], set[bg]);
        assert.ok(ratio >= 4.5, `${name}: ${what} is ${ratio.toFixed(2)}:1`);
      }
    });
  }

  it("meet WCAG AA for the text in the three sample images, which look the same in both themes", () => {
    for (const style of ["paper", "ink", "clay"]) {
      const ratio = contrast(light[`tile-${style}-fg`], light[`tile-${style}-bg`]);
      assert.ok(ratio >= 4.5, `${style} tile is ${ratio.toFixed(2)}:1`);
    }
  });

  it("keep the theme-color meta tags in app/layout.tsx in step with the page backgrounds", () => {
    const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
    assert.ok(layout.includes(`color: "${light.bg}"`), "light theme-color");
    assert.ok(layout.includes(`color: "${dark.bg}"`), "dark theme-color");
  });
});
