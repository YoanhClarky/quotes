import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { changePercent, columnPath, niceMax } from "./chart.ts";

describe("niceMax", () => {
  it("ends the axis on a round number at or above the largest column, in at most five steps", () => {
    const cases: Array<[number, number, number]> = [
      // largest, top of the axis, step
      [1, 1, 1],
      [2, 2, 1],
      [3, 3, 1],
      [5, 5, 1],
      [6, 6, 2],
      [7, 8, 2],
      [11, 15, 5],
      [23, 25, 5],
      [47, 50, 10],
      [99, 100, 20],
      [101, 150, 50],
      [480, 500, 100],
      [1234, 1500, 500],
    ];
    for (const [largest, max, step] of cases) {
      const result = niceMax(largest);
      assert.deepEqual(result, { max, step }, `${largest}`);
      assert.ok(result.max >= largest, `${largest}: the top reaches the largest column`);
      assert.ok(result.max / result.step <= 5, `${largest}: at most five steps`);
      assert.equal(result.max % result.step, 0, `${largest}: the top is a whole number of steps`);
    }
  });

  it("never uses a step under 1 (a count is a whole number)", () => {
    for (let largest = 1; largest < 50; largest++) assert.ok(niceMax(largest).step >= 1 && Number.isInteger(niceMax(largest).step), String(largest));
  });

  it("gives an empty axis something to draw", () => {
    for (const nothing of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(niceMax(nothing), { max: 4, step: 1 });
  });
});

describe("columnPath", () => {
  it("rounds the top by 4 px and keeps the foot square", () => {
    assert.equal(columnPath(10, 20, 24, 100), "M10,120 V24 Q10,20 14,20 H30 Q34,20 34,24 V120 Z");
  });

  it("never rounds more than half the width or the height", () => {
    assert.equal(columnPath(0, 0, 2, 50), "M0,50 V1 Q0,0 1,0 H1 Q2,0 2,1 V50 Z");
    assert.equal(columnPath(0, 0, 24, 2), "M0,2 V2 Q0,0 2,0 H22 Q24,0 24,2 V2 Z");
  });
});

describe("changePercent", () => {
  it("is the change as a whole percentage", () => {
    assert.equal(changePercent(12, 10), 20);
    assert.equal(changePercent(5, 10), -50);
    assert.equal(changePercent(10, 10), 0);
    assert.equal(changePercent(0, 10), -100);
    assert.equal(changePercent(1, 3), -67);
  });

  it("has no percentage when there was nothing before to compare with", () => {
    assert.equal(changePercent(5, 0), null);
    assert.equal(changePercent(0, 0), null);
  });
});
