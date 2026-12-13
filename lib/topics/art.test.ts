import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { THEME_CATEGORIES } from "../quotes/types.ts";
import { ART_KINDS, categoryHue, hashOf, topicArt } from "./art.ts";

describe("topicArt", () => {
  it("is the same picture for the same topic, every time", () => {
    assert.deepEqual(topicArt("courage", "emotions"), topicArt("courage", "emotions"));
  });

  it("gives different topics different pictures", () => {
    const slugs = ["love", "courage", "time", "death", "friendship", "justice", "memory", "freedom", "hope", "wisdom", "fear", "joy"];
    const pictures = new Set(slugs.map((slug) => JSON.stringify(topicArt(slug, "emotions"))));
    assert.equal(pictures.size, slugs.length);
  });

  it("uses every kind of composition over a few hundred topics, none dominating", () => {
    const counts = new Map<string, number>();
    for (let index = 0; index < 512; index++) {
      const kind = topicArt(`topic-${index}`, "general").kind;
      counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    assert.equal(counts.size, ART_KINDS.length);
    for (const [kind, total] of counts) assert.ok(total > 512 / ART_KINDS.length / 2, `${kind}: ${total}`);
  });

  it("draws only plain colours and path commands, so nothing a slug contains can reach the drawing", () => {
    for (const slug of ["love", "a-very-long-topic-name-with-many-words", "x", "<script>", "\"onload=alert(1)", "zh-中文"]) {
      const art = topicArt(slug, "general");
      assert.match(art.from, /^hsl\(\d{1,3} \d{1,3}% \d{1,3}%\)$/);
      assert.match(art.to, /^hsl\(\d{1,3} \d{1,3}% \d{1,3}%\)$/);
      assert.ok(art.layers.length > 0);
      for (const layer of art.layers) {
        assert.match(layer.d, /^[MmLlHhVvQqTtAaZz0-9 .,-]+$/, layer.d);
        assert.ok(layer.opacity > 0 && layer.opacity <= 1);
        assert.ok(layer.fill === null || /^hsl\(/.test(layer.fill));
        assert.ok(layer.stroke === null || /^hsl\(/.test(layer.stroke));
        assert.ok(layer.fill !== null || layer.stroke !== null);
      }
    }
  });

  it("gives the categories colours that are far apart on the wheel", () => {
    const hues = THEME_CATEGORIES.map(categoryHue);
    assert.equal(new Set(hues.map(Math.round)).size, THEME_CATEGORIES.length);
    for (let index = 1; index < hues.length; index++) assert.ok(hues[index]! - hues[index - 1]! >= 20);
  });

  it("keeps the hue of a topic near the one of its category", () => {
    const art = topicArt("some-topic", "politics-and-leadership");
    const hue = Number(/hsl\((\d+)/.exec(art.from)?.[1]);
    const expected = categoryHue("politics-and-leadership") % 360;
    const gap = Math.min(Math.abs(hue - expected), 360 - Math.abs(hue - expected));
    assert.ok(gap <= 20, `${hue} against ${expected}`);
  });
});

describe("hashOf", () => {
  it("is stable and spreads", () => {
    assert.equal(hashOf("seneca"), hashOf("seneca"));
    assert.notEqual(hashOf("seneca"), hashOf("seneci"));
    assert.ok(hashOf("") >= 0);
  });
});
