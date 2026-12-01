/** The arithmetic behind the trend chart: scales, tidy axis ticks and finding the nearest match. */

export interface Pt {
  readonly at: number;
  readonly value: number;
}

/** A round step (1, 2 or 5 times a power of ten) that fits about `count` steps in the span. */
export function niceStep(span: number, count: number): number {
  if (span <= 0 || count <= 0) return 1;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = Number((raw / pow).toPrecision(12));
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
}

/**
 * Axis ticks that cover [min, max] on round numbers; always at least two. `integer` keeps the
 * steps whole (for counts and darts); `nonNegative` never goes below zero (for figures that can't).
 */
export function niceTicks(
  min: number,
  max: number,
  count = 3,
  opts: { integer?: boolean; nonNegative?: boolean } = {},
): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  let lo = min;
  let hi = max;
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.1;
    lo -= pad;
    hi += pad;
  }
  if (opts.nonNegative && min >= 0) lo = Math.max(0, lo);
  let step = niceStep(hi - lo, count);
  if (opts.integer) step = Math.max(1, Math.round(step));
  const first = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let t = first; t < hi + step * 0.999; t += step) ticks.push(Math.round(t / step) * step);
  return ticks;
}

/** Maps a value in [d0, d1] to [r0, r1]; a flat domain maps to the middle of the range. */
export function scale(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  return (v) => (d1 === d0 ? (r0 + r1) / 2 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0));
}

/** The index of the point whose x is closest to `x` (the first if there is a tie). -1 if there are none. */
export function nearestIndex(xs: readonly number[], x: number): number {
  let best = -1;
  let dist = Number.POSITIVE_INFINITY;
  xs.forEach((px, i) => {
    const d = Math.abs(px - x);
    if (d < dist) {
      best = i;
      dist = d;
    }
  });
  return best;
}
