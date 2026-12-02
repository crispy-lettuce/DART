import { createRng } from '../core/rng';
import { type LegRules, STANDARD_LEG, type Scatter, simulateLeg } from './sim';

/** What a bot averaged over many simulated legs. */
export interface BotStats {
  /** Points ÷ darts × 3 over all legs, a bust counting three darts. */
  readonly average: number;
  /** Finishes ÷ darts thrown with the score left a one-dart finish, in percent. */
  readonly checkoutPct: number;
  readonly legs: number;
}

/** Simulates `legs` legs from a fixed seed, so the same bot always gives the same figures. */
export function measureBot(scatter: Scatter, legs: number, seed = 20261201, rules: LegRules = STANDARD_LEG): BotStats {
  const rng = createRng(seed);
  let points = 0;
  let darts = 0;
  let attempts = 0;
  let checkouts = 0;
  for (let i = 0; i < legs; i++) {
    const r = simulateLeg(scatter, rng, rules, 250);
    points += r.points;
    darts += r.darts;
    attempts += r.attempts;
    checkouts += r.checkouts;
  }
  return {
    average: darts === 0 ? 0 : (points / darts) * 3,
    checkoutPct: attempts === 0 ? 0 : (checkouts / attempts) * 100,
    legs,
  };
}

/**
 * The scatter (mm) at which a bot averages `target` over `legs` simulated legs: bisection on the
 * logarithm of the spread, with the same seed each time so the search is steady.
 */
export function solveSigma(target: number, legs: number, seed = 20261201): number {
  let lo = Math.log(2.5);
  let hi = Math.log(120);
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    const sigma = Math.exp(mid);
    // A wider scatter lowers the average, so too high an average means the spread is too small.
    if (measureBot({ sigma, sigmaDouble: sigma }, legs, seed).average > target) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}
