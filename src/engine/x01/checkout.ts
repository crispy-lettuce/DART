import { type Dart, BULL, SCORING_DARTS, label, parseDarts, score } from '../core/dart';
import { CHECKOUT_OVERRIDES } from './checkout-overrides';
import { type FinishRule, isFinishingDart, lowestLeave, maxFinish } from './rules';

/** A checkout route: setup darts, then the finishing dart. */
export type Route = readonly Dart[];

const MAX_DARTS = 3;

const finishers = new Map<FinishRule, readonly Dart[]>();
function finishingDarts(rule: FinishRule): readonly Dart[] {
  let list = finishers.get(rule);
  if (!list) {
    list = SCORING_DARTS.filter((d) => isFinishingDart(d, rule));
    finishers.set(rule, list);
  }
  return list;
}

/**
 * Every legal route that finishes `left` in at most `dartsLeft` darts (1–3) under the
 * finish rule. Setup darts must not bust: they leave at least 2 (Double and Master out)
 * or 1 (Straight out). Routes never contain a miss. Order of setup darts matters
 * (T20 T19 D12 and T19 T20 D12 are both listed).
 */
export function allCheckouts(left: number, dartsLeft: number, rule: FinishRule): Route[] {
  const routes: Route[] = [];
  const low = lowestLeave(rule);
  const finish = finishingDarts(rule);
  const walk = (rest: number, prefix: Dart[], darts: number): void => {
    for (const d of finish) if (score(d) === rest) routes.push([...prefix, d]);
    if (darts <= 1) return;
    for (const d of SCORING_DARTS) {
      const after = rest - score(d);
      if (after >= low) walk(after, [...prefix, d], darts - 1);
    }
  };
  if (Number.isInteger(left) && left > 0) walk(left, [], Math.min(dartsLeft, MAX_DARTS));
  return routes;
}

const minDartsCache = new Map<FinishRule, Int8Array>();
/** Fewest darts needed to finish each score from 0 to 180 (0 = impossible in one visit). */
function minDartsTable(rule: FinishRule): Int8Array {
  let table = minDartsCache.get(rule);
  if (table) return table;
  table = new Int8Array(181);
  const low = lowestLeave(rule);
  for (const d of finishingDarts(rule)) table[score(d)] = 1;
  for (let darts = 2; darts <= MAX_DARTS; darts++) {
    for (let s = 1; s <= 180; s++) {
      if (table[s] !== 0) continue;
      for (const d of SCORING_DARTS) {
        const after = s - score(d);
        if (after >= low && (table[after] ?? 0) > 0 && (table[after] ?? 0) < darts) {
          table[s] = darts;
          break;
        }
      }
    }
  }
  minDartsCache.set(rule, table);
  return table;
}

/** Fewest darts that can finish this score, or null if it can't be finished in one visit. */
export function minDartsToFinish(left: number, rule: FinishRule): number | null {
  if (!Number.isInteger(left) || left < 1 || left > 180) return null;
  const n = minDartsTable(rule)[left] ?? 0;
  return n === 0 ? null : n;
}

export function canFinish(left: number, dartsLeft: number, rule: FinishRule): boolean {
  const n = minDartsToFinish(left, rule);
  return n !== null && n <= dartsLeft;
}

/**
 * Scores up to the rule's maximum finish that can't be finished in 3 darts. Double out:
 * 159, 162, 163, 165, 166, 168, 169. Master and Straight out: 163, 166, 169, 172, 173,
 * 175, 176, 178, 179 (P4).
 */
export function bogeyNumbers(rule: FinishRule): number[] {
  const out: number[] = [];
  for (let s = lowestLeave(rule) === 2 ? 2 : 1; s <= maxFinish(rule); s++) {
    if (minDartsToFinish(s, rule) === null) out.push(s);
  }
  return out;
}

// ---- Ranking (R5) -------------------------------------------------------------

/** Most-thrown doubles first (spec: D16, D20, D8, D12, D10…), then the rest, bull last. */
const DOUBLE_PREFERENCE = [16, 20, 8, 12, 10, 18, 4, 6, 14, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

function finishRank(d: Dart, rule: FinishRule): number {
  if (d.segment === BULL) return d.multiplier === 2 ? 90 : 95;
  if (rule === 'straight' && d.multiplier === 1) return 20 - d.segment; // big singles first
  if (d.multiplier === 2) return (rule === 'straight' ? 40 : 0) + DOUBLE_PREFERENCE.indexOf(d.segment);
  return (rule === 'straight' ? 20 : 40) + (20 - d.segment); // trebles, T20 first
}

/** Setup darts: trebles from T20 down, then singles from 20 down, then doubles, then the bull. */
function setupRank(d: Dart): number {
  if (d.segment === BULL) return d.multiplier === 2 ? 81 : 80;
  if (d.multiplier === 3) return 20 - d.segment;
  if (d.multiplier === 1) return 20 + (20 - d.segment);
  return 40 + (20 - d.segment);
}

const count = (r: Route, test: (d: Dart) => boolean): number => r.filter(test).length;

/** Setup darts by rank, best first, so permutations of the same set-up compare equal. */
const sortedSetup = (r: Route): number[] =>
  r
    .slice(0, -1)
    .map(setupRank)
    .sort((x, y) => x - y);

function compareRoutes(a: Route, b: Route, rule: FinishRule, preferred: number | undefined): number {
  if (a.length !== b.length) return a.length - b.length;
  const fa = a[a.length - 1] as Dart;
  const fb = b[b.length - 1] as Dart;
  if (preferred !== undefined) {
    const pa = isPreferred(fa, preferred) ? 0 : 1;
    const pb = isPreferred(fb, preferred) ? 0 : 1;
    if (pa !== pb) return pa - pb;
  }
  const setupA = a.slice(0, -1);
  const setupB = b.slice(0, -1);
  const keys: [number, number][] = [
    [count(a, (d) => d.segment === BULL), count(b, (d) => d.segment === BULL)],
    [count(setupA, (d) => d.multiplier === 2), count(setupB, (d) => d.multiplier === 2)],
    [count(setupA, (d) => d.multiplier === 3), count(setupB, (d) => d.multiplier === 3)],
    [finishRank(fa, rule), finishRank(fb, rule)],
  ];
  for (const [x, y] of keys) if (x !== y) return x - y;
  const ra = sortedSetup(a);
  const rb = sortedSetup(b);
  for (let i = 0; i < ra.length; i++) {
    const d = (ra[i] ?? 0) - (rb[i] ?? 0);
    if (d !== 0) return d;
  }
  // Same set-up darts in a different order: biggest first (T20 S20 D20, not S20 T20 D20).
  for (let i = 0; i < setupA.length; i++) {
    const d = score(setupB[i] as Dart) - score(setupA[i] as Dart);
    if (d !== 0) return d;
  }
  return 0;
}

function isPreferred(d: Dart, preferred: number): boolean {
  return d.multiplier === 2 && d.segment === preferred;
}

const overrideCache = new Map<number, Route>();
function overrideFor(left: number): Route | undefined {
  if (overrideCache.size === 0) {
    for (const [s, o] of Object.entries(CHECKOUT_OVERRIDES)) overrideCache.set(Number(s), parseDarts(o.route));
  }
  return overrideCache.get(left);
}

export interface CheckoutOptions {
  /** The thrower's preferred double (1–20, or 25 for the bull). */
  readonly preferredDouble?: number;
  /** Ignore the hand-picked override table (for tests and the review list). */
  readonly ignoreOverrides?: boolean;
}

/**
 * The suggested route, or null when the score can't be finished with the darts left.
 *
 * Ranking: fewest darts; then ending on the player's preferred double; then (Double
 * out only) the route from published charts, if it fits in the darts left (see
 * checkout-overrides.ts); then fewest bulls; then no
 * double as a set-up dart; then fewest trebles as set-ups (a single that leaves a double
 * is safer); then the most common finishing double; then T20/T19 set-ups first, with
 * the biggest set-up dart thrown first.
 */
export function bestCheckout(
  left: number,
  dartsLeft: number,
  rule: FinishRule,
  options: CheckoutOptions = {},
): Route | null {
  const need = minDartsToFinish(left, rule);
  if (need === null || need > dartsLeft) return null;
  const routes = allCheckouts(left, need, rule).filter((r) => r.length === need);
  const preferred = options.preferredDouble;
  const onPreferred =
    preferred === undefined ? [] : routes.filter((r) => isPreferred(r[r.length - 1] as Dart, preferred));
  if (onPreferred.length === 0 && rule === 'double' && options.ignoreOverrides !== true) {
    // An override may use one dart more than the fewest, to avoid needing the bull.
    const o = overrideFor(left);
    if (o && o.length <= dartsLeft) return o;
  }
  const pool = onPreferred.length > 0 ? onPreferred : routes;
  let best = pool[0] ?? null;
  for (const r of pool) if (best === null || compareRoutes(r, best, rule, preferred) < 0) best = r;
  return best;
}

export function routeLabel(r: Route): string {
  return r.map(label).join(' ');
}
