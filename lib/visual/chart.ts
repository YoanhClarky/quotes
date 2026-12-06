/**
 * The arithmetic of the back office's charts, apart from the drawing so that it is tested: where the
 * axis ends and the shape of a column.
 */

/**
 * The top of the y axis for counts: the next round number (1, 2, 5, 10, 20, 50, 100...) at or above the
 * largest column, with at most five steps, so the grid lines fall on clean whole values. Counts are whole
 * numbers, so a step is never below 1.
 */
export function niceMax(largest: number): { max: number; step: number } {
  if (!Number.isFinite(largest) || largest <= 0) return { max: 4, step: 1 };
  const exponent = Math.max(1, 10 ** Math.floor(Math.log10(largest / 4)));
  for (const factor of [1, 2, 5, 10]) {
    const step = factor * exponent;
    if (Math.ceil(largest / step) <= 5) return { max: Math.ceil(largest / step) * step, step };
  }
  return { max: Math.ceil(largest), step: Math.ceil(largest) };
}

/**
 * A column with its top corners rounded by up to 4 px and its foot square on the baseline: the spec of
 * a bar. The rounding never exceeds half the width or the height, so a one-pixel column stays a column.
 */
export function columnPath(x: number, y: number, width: number, height: number): string {
  const radius = Math.min(4, width / 2, height);
  return `M${x},${y + height} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + width - radius} Q${x + width},${y} ${x + width},${y + radius} V${y + height} Z`;
}

/** The change from a period to the one before, as a whole percentage, or null when there is nothing to compare (nothing before). */
export function changePercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}
