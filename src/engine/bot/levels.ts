import {
  BOT_MAX_AVERAGE,
  BOT_MAX_CHECKOUT,
  BOT_MAX_LEVEL,
  BOT_MIN_AVERAGE,
  BOT_MIN_CHECKOUT,
  BOT_MIN_LEVEL,
  type BotSpec,
} from './spec';
import type { Scatter } from './sim';

/**
 * The 20 levels. `target` runs in a straight line from 20 (level 1) to 110 (level 20); `sigma` is the
 * scatter in mm that makes a bot average that over simulated 501 legs; `average` and `checkoutPct` are
 * what 10,000 simulated legs gave with that scatter, and `mpr` the marks per round over simulated solo
 * Cricket games. Made by `npm run calibrate:bot`; a test checks
 * the table still holds.
 */
export interface LevelInfo {
  readonly level: number;
  readonly target: number;
  readonly sigma: number;
  readonly average: number;
  readonly checkoutPct: number;
  /** Marks per round in solo Cricket games with the same scatter (R10). */
  readonly mpr: number;
}

export const LEVELS: readonly LevelInfo[] = [
  { level: 1, target: 20.0, sigma: 37.24, average: 20.02, checkoutPct: 4.4, mpr: 0.91 },
  { level: 2, target: 24.74, sigma: 31.46, average: 24.52, checkoutPct: 6.0, mpr: 1.11 },
  { level: 3, target: 29.47, sigma: 26.49, average: 29.44, checkoutPct: 8.0, mpr: 1.37 },
  { level: 4, target: 34.21, sigma: 23.44, average: 33.68, checkoutPct: 10.0, mpr: 1.57 },
  { level: 5, target: 38.95, sigma: 20.3, average: 38.91, checkoutPct: 12.2, mpr: 1.92 },
  { level: 6, target: 43.68, sigma: 18.2, average: 43.73, checkoutPct: 14.5, mpr: 2.14 },
  { level: 7, target: 48.42, sigma: 16.44, average: 48.45, checkoutPct: 16.6, mpr: 2.42 },
  { level: 8, target: 53.16, sigma: 14.95, average: 53.36, checkoutPct: 19.1, mpr: 2.69 },
  { level: 9, target: 57.89, sigma: 13.75, average: 57.98, checkoutPct: 21.5, mpr: 2.93 },
  { level: 10, target: 62.63, sigma: 12.65, average: 62.65, checkoutPct: 23.9, mpr: 3.22 },
  { level: 11, target: 67.37, sigma: 11.72, average: 67.09, checkoutPct: 26.2, mpr: 3.46 },
  { level: 12, target: 72.11, sigma: 10.69, average: 72.1, checkoutPct: 28.7, mpr: 3.77 },
  { level: 13, target: 76.84, sigma: 9.83, average: 76.91, checkoutPct: 31.1, mpr: 4.05 },
  { level: 14, target: 81.58, sigma: 8.95, average: 82.13, checkoutPct: 34.4, mpr: 4.34 },
  { level: 15, target: 86.32, sigma: 8.27, average: 86.45, checkoutPct: 36.7, mpr: 4.58 },
  { level: 16, target: 91.05, sigma: 7.57, average: 91.12, checkoutPct: 40.1, mpr: 4.87 },
  { level: 17, target: 95.79, sigma: 6.94, average: 95.78, checkoutPct: 43.3, mpr: 5.16 },
  { level: 18, target: 100.53, sigma: 6.38, average: 100.3, checkoutPct: 46.2, mpr: 5.36 },
  { level: 19, target: 105.26, sigma: 5.8, average: 105.52, checkoutPct: 50.2, mpr: 5.65 },
  { level: 20, target: 110.0, sigma: 5.37, average: 109.88, checkoutPct: 53.5, mpr: 5.85 },
];

/** Target three-dart average and the scatter that gives it, for a custom bot (10 to 120 in steps of 5). */
export const AVERAGE_SCATTER: readonly (readonly [number, number])[] = [
  [10, 62.72],
  [15, 46.99],
  [20, 37.24],
  [25, 30.82],
  [30, 26.11],
  [35, 22.52],
  [40, 19.93],
  [45, 17.68],
  [50, 15.82],
  [55, 14.37],
  [60, 13.26],
  [65, 12.06],
  [70, 11.04],
  [75, 10.12],
  [80, 9.26],
  [85, 8.48],
  [90, 7.68],
  [95, 7.04],
  [100, 6.44],
  [105, 5.82],
  [110, 5.37],
  [115, 4.92],
  [120, 4.52],
];

/** The scatter for a target average, read between the calibrated points (straight on the logarithm of the scatter). */
export function sigmaForAverage(average: number): number {
  const a = Math.min(BOT_MAX_AVERAGE, Math.max(BOT_MIN_AVERAGE, average));
  for (let i = 1; i < AVERAGE_SCATTER.length; i++) {
    const [a1, s1] = AVERAGE_SCATTER[i] as readonly [number, number];
    const [a0, s0] = AVERAGE_SCATTER[i - 1] as readonly [number, number];
    if (a <= a1) {
      const t = (a - a0) / (a1 - a0);
      return Math.exp(Math.log(s0) + t * (Math.log(s1) - Math.log(s0)));
    }
  }
  return (AVERAGE_SCATTER.at(-1) as readonly [number, number])[1];
}

/** Error function (Abramowitz and Stegun 7.1.26), accurate to about 1.5e-7. */
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

/**
 * The chance a dart aimed at the middle of a double lands in it: the ring is 8 mm deep and about 52 mm
 * across, so with a scatter of `sigma` mm in each direction it is the chance of being within 4 mm
 * either side radially and 26 mm either side sideways.
 */
export function doubleHitChance(sigma: number): number {
  const s = sigma * Math.SQRT2;
  return erf(4 / s) * erf(26 / s);
}

/** The scatter at which the chance of hitting a double is `pct` percent (a custom bot's checkout percentage). */
export function sigmaForDoublePct(pct: number): number {
  const target = Math.min(BOT_MAX_CHECKOUT, Math.max(BOT_MIN_CHECKOUT, pct)) / 100;
  let lo = 0.3;
  let hi = 200;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    // More scatter, fewer hits.
    if (doubleHitChance(mid) > target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function levelInfo(level: number): LevelInfo {
  const l = Math.min(BOT_MAX_LEVEL, Math.max(BOT_MIN_LEVEL, Math.round(level)));
  return LEVELS[l - 1] as LevelInfo;
}

/** The scatter a bot throws with: one spread for most darts and one for darts at a double. */
export function botScatter(spec: BotSpec): Scatter {
  if (spec.kind === 'level') {
    const sigma = levelInfo(spec.level).sigma;
    return { sigma, sigmaDouble: sigma };
  }
  const sigma = sigmaForAverage(spec.average);
  return { sigma, sigmaDouble: spec.checkoutPct === null ? sigma : sigmaForDoublePct(spec.checkoutPct) };
}

/** The three-dart average a bot is meant to have (before a custom checkout percentage shifts it a little). */
export function botTargetAverage(spec: BotSpec): number {
  return spec.kind === 'level' ? levelInfo(spec.level).target : spec.average;
}
